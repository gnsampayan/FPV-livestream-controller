"""Tests for UDP link recovery, using a real loopback socket as the relay."""

from __future__ import annotations

import select
import socket
from typing import Iterator

import pytest

from fpv_control.config import load_config
from fpv_control.daemon import ControlDaemon
from fpv_control.protocol import PingPacket, build_ping_datagram

KEY = b"test-key"
RECEIVE_TIMEOUT_S = 2.0


class FakeClock:
    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def relay() -> Iterator[socket.socket]:
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.bind(("127.0.0.1", 0))
        yield sock


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock()


@pytest.fixture
def daemon(relay: socket.socket, clock: FakeClock) -> Iterator[ControlDaemon]:
    config = load_config(
        {
            "CONTROL_RELAY_HOST": "127.0.0.1",
            "CONTROL_RELAY_PORT": str(relay.getsockname()[1]),
            "AUTH_TOKEN": KEY.decode("ascii"),
        }
    )
    instance = ControlDaemon(config, clock=clock)
    instance._ensure_udp(clock.now)
    yield instance
    instance._close_udp()


def open_socket(daemon: ControlDaemon) -> socket.socket:
    assert daemon._udp is not None
    return daemon._udp


def send_ping(relay: socket.socket, daemon: ControlDaemon, seq: int) -> None:
    """Send a relay ping and let the daemon read it."""
    sock = open_socket(daemon)
    relay.sendto(build_ping_datagram(KEY, PingPacket(seq=seq, relay_ts_ms=1)), sock.getsockname())
    readable, _, _ = select.select([sock], [], [], RECEIVE_TIMEOUT_S)
    assert readable, "ping never arrived"
    daemon._drain_udp()


def test_silent_link_is_reopened_with_a_new_socket(daemon: ControlDaemon, clock: FakeClock) -> None:
    original = open_socket(daemon)

    clock.now = daemon._config.relay_silence_timeout_s + 0.1
    daemon._close_udp_if_silent(clock.now)
    assert daemon._udp is None

    daemon._ensure_udp(clock.now)
    assert open_socket(daemon) is not original


def test_link_is_kept_within_the_silence_timeout(daemon: ControlDaemon, clock: FakeClock) -> None:
    original = open_socket(daemon)

    clock.now = daemon._config.relay_silence_timeout_s - 0.1
    daemon._close_udp_if_silent(clock.now)
    assert daemon._udp is original


def test_hearing_the_relay_restarts_the_timeout(
    daemon: ControlDaemon, relay: socket.socket, clock: FakeClock
) -> None:
    original = open_socket(daemon)
    timeout = daemon._config.relay_silence_timeout_s

    clock.now = timeout - 0.1
    send_ping(relay, daemon, seq=1)

    clock.now = timeout + 0.1
    daemon._close_udp_if_silent(clock.now)
    assert daemon._udp is original


def test_reopened_link_receives_and_clears_the_silent_state(
    daemon: ControlDaemon, relay: socket.socket, clock: FakeClock
) -> None:
    clock.now = daemon._config.relay_silence_timeout_s + 0.1
    daemon._close_udp_if_silent(clock.now)
    assert daemon._relay_silent

    daemon._ensure_udp(clock.now)
    send_ping(relay, daemon, seq=1)
    assert not daemon._relay_silent
