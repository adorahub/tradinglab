from decimal import Decimal

import pytest

from backend.ingestion import Deal
from backend.reconstruction import reconstruct


def fill(ticket, side, entry, volume, price, *, position="17", profit=0, commission=0, swap=0):
    return Deal(
        deal_ticket=str(ticket), order_ticket=str(ticket + 100), position_identifier=position,
        broker_time_msc=1700000000000 + ticket, symbol="GBPUSD", deal_type=side,
        entry=entry, reason=0, price=price, volume=volume, profit=profit,
        commission=commission, swap=swap, fee=0,
    )


def test_partial_entries_and_exits_use_position_ids_and_weighted_prices():
    data = [
        fill(1, 0, 0, 0.2, 1.2, commission=-2),
        fill(2, 0, 0, 0.3, 1.3, commission=-3),
        fill(3, 1, 1, 0.25, 1.4, profit=120, commission=-2),
        fill(4, 1, 1, 0.25, 1.5, profit=150, commission=-2, swap=-5),
    ]
    initial, = reconstruct(data[:3])
    assert initial.remaining == Decimal("0.25")
    assert initial.closed_msc is None
    complete, = reconstruct(data[::-1])
    assert (complete.entry_price, complete.exit_price) == (Decimal("1.26"), Decimal("1.45"))
    assert complete.net == Decimal("256")
    assert complete.deal_tickets == ["1", "2", "3", "4"]


def test_netting_reversal_splits_volume_and_costs_once():
    closed, short = reconstruct([
        fill(1, 0, 0, 1, 1.2, commission=-2),
        fill(2, 1, 2, 3, 1.3, profit=100, commission=-9, swap=-1),
    ])
    assert (closed.direction, short.direction) == (1, -1)
    assert closed.remaining == 0
    assert short.remaining == 2
    assert closed.net == 94
    assert short.net == -6
    assert closed.closed_msc == short.opened_msc


def test_hedged_positions_and_close_by_remain_separate():
    long, short = reconstruct([
        fill(1, 0, 0, 1, 1.2),
        fill(2, 1, 0, 1, 1.3, position="18"),
        fill(3, 1, 3, 1, 1.25, profit=50),
        fill(4, 0, 3, 1, 1.25, position="18"),
    ])
    assert (long.position_identifier, short.position_identifier) == ("17", "18")
    assert long.net + short.net == 50
    assert long.remaining == short.remaining == 0


def test_incomplete_history_raises_instead_of_inventing_an_entry():
    with pytest.raises(ValueError, match="Missing matching entry"):
        reconstruct([fill(1, 1, 1, 1, 1.2)])
