import { useState } from 'react'
import { matchingProviders, type AccountProvider } from './accountProviders'

export default function ProviderPicker({ provider, onSelect }: { provider: AccountProvider | undefined; onSelect: (provider: AccountProvider | undefined) => void }) {
  const [kind, setKind] = useState<AccountProvider['category']>('Broker')
  const [search, setSearch] = useState('')
  const providers = matchingProviders(search, kind)
  return <div className="mt5-provider-picker">
    <label>Provider type<select value={kind} onChange={event => {
      setKind(event.target.value as AccountProvider['category'])
      setSearch('')
      onSelect(undefined)
    }}><option>Broker</option><option>Prop firm</option></select></label>
    <label>Search providers<input value={search} onChange={event => setSearch(event.target.value)} placeholder={kind === 'Broker' ? 'Search brokers' : 'Search prop firms'} /></label>
    <label>Provider<select aria-label="Provider" value={provider?.name ?? ''} onChange={event => onSelect(providers.find(item => item.name === event.target.value))}>
      <option value="">{kind === 'Broker' ? 'Other Broker · enter manually' : 'Other Prop Firm · enter manually'}</option>
      {provider && !providers.includes(provider) && <option value={provider.name}>{provider.name}</option>}
      {providers.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
    </select></label>
    {provider ? <>
      <input type="hidden" name="broker" value={provider.name} />
      <p className="mt5-provider-summary">
        <span className="mt5-brand-mark" aria-hidden="true">{provider.logo ? <img src={provider.logo} alt="" /> : provider.mark || provider.name.slice(0, 2).toUpperCase()}</span>
        <span>{provider.mt5 === 'documented' ? 'MT5 documented · EdgeAura sync untested' : provider.mt5 === 'different-platform' ? 'This provider uses a different platform.' : 'Confirm MT5 availability for your region and account with the provider.'}{provider.source && <> <a href={provider.source} target="_blank" rel="noreferrer">Platform information</a></>}</span>
      </p>
    </> : <label>{kind === 'Broker' ? 'Broker name' : 'Prop firm name'}<input name="broker" maxLength={120} required placeholder="Enter the provider name" /></label>}
  </div>
}
