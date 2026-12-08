export const tradingPlatforms = [
  { id: 'mt5-hosted', label: 'MetaTrader 5', mark: 'MT5', status: 'Connector built · live validation pending' },
  { id: 'mt4', label: 'MetaTrader 4', mark: 'MT4', status: 'Coming soon' },
  { id: 'ctrader', label: 'cTrader', mark: 'cT', status: 'Coming soon' },
  { id: 'tradelocker', label: 'TradeLocker', mark: 'TL', status: 'Coming soon' },
  { id: 'matchtrader', label: 'Match-Trader', mark: 'MT', status: 'Coming soon' },
  { id: 'dxtrade', label: 'DXtrade', mark: 'DX', status: 'Coming soon' },
  { id: 'tradovate', label: 'Tradovate', mark: 'TV', status: 'Coming soon' },
  { id: 'ninjatrader', label: 'NinjaTrader', mark: 'NT', status: 'Coming soon' },
  { id: 'tradingview', label: 'TradingView', mark: 'TV', status: 'Coming soon' },
  { id: 'ibkr', label: 'Interactive Brokers', mark: 'IB', status: 'Coming soon' },
] as const

export type AccountProvider = {
  name: string
  category: 'Broker' | 'Prop firm'
  mt5: 'documented' | 'verify' | 'different-platform'
  source?: string
  mark?: string
  logo?: string
}

const mt5Directory = 'https://www.metatrader5.com/en/find-broker'
export const accountProviders: AccountProvider[] = [
  { name: 'Exness', category: 'Broker', mt5: 'documented', source: 'https://get.exness.help/hc/en-us/articles/360011514572-MT5-Trading-guide-Desktop' },
  { name: 'IC Markets', category: 'Broker', mt5: 'documented', source: mt5Directory },
  { name: 'Pepperstone', category: 'Broker', mt5: 'documented', source: 'https://pepperstone.com/en/platforms/metatrader-5' },
  { name: 'XM', category: 'Broker', mt5: 'documented', source: mt5Directory },
  { name: 'FP Markets', category: 'Broker', mt5: 'documented', source: 'https://www.fpmarkets.com/platforms/mt5/' },
  { name: 'Tickmill', category: 'Broker', mt5: 'documented', source: 'https://www.tickmill.com/eu/about/faq/how-do-i-access-the-metatrader-webtrader-platform' },
  { name: 'OANDA', category: 'Broker', mt5: 'documented', source: 'https://www.oanda.com/eu-en/metatrader5' },
  { name: 'FXTM', category: 'Broker', mt5: 'documented', source: 'https://www.fxtm.com/en/trading/platforms/metatrader-5/' },
  { name: 'HFM', category: 'Broker', mt5: 'documented', source: 'https://www.hfm.com/int/en/platforms/mt5-terminal' },
  { name: 'Vantage', category: 'Broker', mt5: 'documented', source: 'https://www.vantagemarkets.com/trading-platform/metatrader-5/' },
  { name: 'FBS', category: 'Broker', mt5: 'documented', source: 'https://fbs.com/trading/platforms/mt5' },
  { name: 'Eightcap', category: 'Broker', mt5: 'documented', source: 'https://www.eightcap.com/en/traders/platforms/metatrader-5/download-mt5/' },
  { name: 'AvaTrade', category: 'Broker', mt5: 'documented', source: 'https://www.avatrade.com/trading-platforms/metatrader-5' },
  { name: 'FXCM', category: 'Broker', mt5: 'verify', source: 'https://www.fxcm.com/markets/help/trading-with-metatrader-4-does-fxcm-offer-metatrader-5/' },
  { name: 'Forex.com', category: 'Broker', mt5: 'documented', source: 'https://www.forex.com/en/trading-platforms/metatrader-5/' },
  { name: 'FTMO', category: 'Prop firm', mt5: 'documented', source: 'https://ftmo.com/en/faq/how-do-i-log-in-to-mt5/' },
  { name: 'FundedNext', category: 'Prop firm', mt5: 'documented', source: 'https://help.fundednext.com/en/articles/8019808-which-platforms-can-i-use-for-trading-at-fundednext' },
  { name: 'Goat Funded Trader', category: 'Prop firm', mt5: 'documented', source: 'https://help.goatfundedtrader.com/en/articles/10741900-which-platforms-can-i-trade-on' },
  { name: 'FundingPips', category: 'Prop firm', mt5: 'documented', source: 'https://help.fundingpips.com/hc/en-us/articles/43468639481105-Account-Workspace' },
  { name: 'The5ers', category: 'Prop firm', mt5: 'documented', source: 'https://the5ers.com/faqs/which-trading-platform-do-you-use/' },
  { name: 'Alpha Capital Group', category: 'Prop firm', mt5: 'documented', source: 'https://help.alphacapitalgroup.uk/en/articles/6933883-what-trading-platforms-are-available-for-use' },
  { name: 'E8 Markets', category: 'Prop firm', mt5: 'documented', source: 'https://help.e8markets.com/en/articles/9799834-available-trading-platforms' },
  { name: 'Topstep', category: 'Prop firm', mt5: 'different-platform', source: 'https://help.topstep.com/en/articles/8284199-new-to-topstep-start-here' },
  { name: 'Apex Trader Funding', category: 'Prop firm', mt5: 'different-platform', source: 'https://apextraderfunding.com/help-center/tradovate/tradovate-x-ninjatrader8-connection-guide/' },
]

export function matchingProviders(search: string, category: AccountProvider['category']) {
  const query = search.toLowerCase().trim()
  return accountProviders.filter(provider => provider.category === category && provider.name.toLowerCase().includes(query))
}
