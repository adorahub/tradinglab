"""Derive closed position lifecycles from complete MT5 trading-deal history."""

from dataclasses import dataclass, field
from decimal import Decimal, localcontext

from .ingestion import Deal

ZERO = Decimal(0)
TRADE_TYPES = {0: 1, 1: -1}  # DEAL_TYPE_BUY, DEAL_TYPE_SELL
ENTRY_IN, ENTRY_OUT, ENTRY_INOUT, ENTRY_OUT_BY = range(4)


@dataclass
class Lifecycle:
    position_identifier: str
    symbol: str
    direction: int
    opened_msc: int
    closed_msc: int | None = None
    entered_volume: Decimal = ZERO
    exited_volume: Decimal = ZERO
    weighted_entries: Decimal = ZERO
    weighted_exits: Decimal = ZERO
    profit: Decimal = ZERO
    costs: Decimal = ZERO
    commission: Decimal = ZERO
    swap: Decimal = ZERO
    fee: Decimal = ZERO
    exit_fills: list[dict] = field(default_factory=list)
    deal_tickets: list[str] = field(default_factory=list)

    @property
    def remaining(self):
        return self.entered_volume - self.exited_volume

    @property
    def net(self):
        return self.profit + self.costs

    @property
    def entry_price(self):
        return self.weighted_entries / self.entered_volume

    @property
    def exit_price(self):
        return self.weighted_exits / self.exited_volume if self.exited_volume else None


def reconstruct(deals: list[Deal]) -> list[Lifecycle]:
    """Return open and closed lifecycles for one account.

    Non-trading ledger deals are outside position P&L. Incomplete or inconsistent
    histories are surfaced so the caller can reconcile them before reporting.
    """
    active: dict[str, Lifecycle] = {}
    lifecycles: list[Lifecycle] = []
    seen: set[str] = set()
    with localcontext() as context:
        context.prec = 38
        for deal in sorted(deals, key=lambda item: (item.broker_time_msc, int(item.deal_ticket))):
            if deal.deal_ticket in seen:
                raise ValueError("Duplicate MT5 deal " + deal.deal_ticket)
            seen.add(deal.deal_ticket)
            side = TRADE_TYPES.get(deal.deal_type)
            if side is None:
                continue
            position = deal.position_identifier
            volume = Decimal(str(deal.volume))
            price = Decimal(str(deal.price))
            profit = Decimal(str(deal.profit))
            swap = Decimal(str(deal.swap))
            commission = Decimal(str(deal.commission))
            fee = Decimal(str(deal.fee))
            costs = commission + fee
            if not position or position == "0" or not deal.symbol or volume <= 0:
                raise ValueError("Missing position fields on deal " + deal.deal_ticket)
            current = active.get(position)
            if current and deal.symbol != current.symbol:
                raise ValueError("Position symbol changed on deal " + deal.deal_ticket)
            if deal.entry == ENTRY_IN:
                if current is None:
                    current = Lifecycle(position, deal.symbol, side, deal.broker_time_msc)
                    active[position] = current
                    lifecycles.append(current)
                if current.direction != side:
                    raise ValueError("Opposite entry on deal " + deal.deal_ticket)
                current.entered_volume += volume
                current.weighted_entries += volume * price
                current.profit += profit
                current.costs += costs + swap
                current.commission += commission
                current.swap += swap
                current.fee += fee
                current.deal_tickets.append(deal.deal_ticket)
                continue
            if current is None or side == current.direction:
                raise ValueError("Missing matching entry for deal " + deal.deal_ticket)
            if deal.entry == ENTRY_INOUT:
                if volume <= current.remaining:
                    raise ValueError("Invalid reversal volume on deal " + deal.deal_ticket)
            elif deal.entry not in (ENTRY_OUT, ENTRY_OUT_BY) or volume > current.remaining:
                raise ValueError("Invalid exit on deal " + deal.deal_ticket)

            closing = min(current.remaining, volume)
            opening = volume - closing
            exit_commission = commission * closing / volume
            exit_fee = fee * closing / volume
            exit_cost = exit_commission + exit_fee
            current.exited_volume += closing
            current.weighted_exits += closing * price
            current.profit += profit
            current.costs += exit_cost + swap
            current.commission += exit_commission
            current.swap += swap
            current.fee += exit_fee
            current.exit_fills.append({
                "time_msc": deal.broker_time_msc, "price": float(price), "volume": float(closing),
                "net": float(profit + exit_cost + swap), "deal_ticket": deal.deal_ticket,
            })
            current.deal_tickets.append(deal.deal_ticket)
            if current.remaining == 0:
                current.closed_msc = deal.broker_time_msc
                del active[position]
            if opening:
                replacement = Lifecycle(
                    position, deal.symbol, side, deal.broker_time_msc,
                    entered_volume=opening, weighted_entries=opening * price,
                    costs=costs - exit_cost, commission=commission - exit_commission, fee=fee - exit_fee, deal_tickets=[deal.deal_ticket],
                )
                active[position] = replacement
                lifecycles.append(replacement)
    return lifecycles
