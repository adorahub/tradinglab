import { Activity, ArrowRight, ChevronDown, Menu, X } from 'lucide-react'
import { motion, useTransform, type MotionValue } from 'framer-motion'
import { useRef, useState } from 'react'
import './landing-menu.css'

const groups = {
  Products: [
    ['Trading Journal', '/#journal'],
    ['Backtesting Studio', '/#studio'],
    ['Performance Analytics', '/#analytics'],
    ['Explore features', '/features#features'],
  ],
  Solutions: [
    ['Review your trades', '/#review'],
    ['Practice with historical data', '/#studio'],
    ['Connect a trading account', '/#accounts'],
  ],
  Resources: [
    ['Workspace guide', '/features#workspace'],
    ['Market Data Center', '/#market'],
    ['Open demo', '/#overview'],
  ],
}

function MenuGroup({ label }: { label: keyof typeof groups }) {
  return <details className="landing-menu-group" name="landing-menu">
    <summary>{label}<ChevronDown size={16} aria-hidden="true" /></summary>
    <ul>{groups[label].map(([text, href]) => <li key={text}><a href={href}>{text}</a></li>)}</ul>
  </details>
}

export default function LandingMenu({ scrollProgress }: { scrollProgress: MotionValue<number> }) {
  const [open, setOpen] = useState(false)
  const progressOffset = useTransform(scrollProgress, progress => 1 - progress)
  const toggle = useRef<HTMLButtonElement>(null)
  const nav = useRef<HTMLElement>(null)

  function closeGroups() {
    nav.current?.querySelectorAll('details[open]').forEach(group => group.removeAttribute('open'))
  }

  return <header className="landing-menu" onKeyDown={event => {
    if (event.key !== 'Escape') return
    const group = nav.current?.querySelector('details[open]')
    if (group) {
      closeGroups()
      group.querySelector('summary')?.focus()
    } else if (open) {
      setOpen(false)
      toggle.current?.focus()
    }
  }}>
    <motion.svg className="landing-menu-progress" aria-hidden="true" focusable="false" style={{ strokeDashoffset: progressOffset }}>
      <rect width="100%" height="100%" rx={22.5} pathLength={1}
        fill="none" stroke="currentColor" strokeWidth={3}
        strokeDasharray="1 1" />
    </motion.svg>
    <div className="landing-menu-inner">
      <a className="landing-menu-brand" href="/" aria-label="EdgeAura home">
        <Activity size={22} aria-hidden="true" />
        <span className="landing-brand-wordmark" aria-hidden="true">
          <span className="landing-brand-edge">Edge</span>
          <span className="landing-brand-aura">
            {'Aura'.split('').map((letter, index) => (
              <span key={index} style={{ animationDelay: `${0.55 + index * 0.14}s` }}>{letter}</span>
            ))}
          </span>
        </span>
      </a>
      <button ref={toggle} type="button" className="landing-menu-toggle" aria-controls="landing-navigation"
        aria-expanded={open} aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => {
          if (open) closeGroups()
          setOpen(!open)
        }}>
        {open ? <X size={24} /> : <Menu size={24} />}
      </button>
      <nav id="landing-navigation" ref={nav} aria-label="Site navigation" data-open={open} onClick={event => {
        if (event.target instanceof Element && event.target.closest('a')) {
          closeGroups()
          setOpen(false)
        }
      }}>
        <MenuGroup label="Products" />
        <MenuGroup label="Solutions" />
        <a href="/#accounts">Supported Brokers</a>
        <a href="#pricing">Pricing</a>
        <MenuGroup label="Resources" />
        <div className="landing-menu-actions">
          <a href="/sign-in">Log In</a>
          <a className="landing-menu-cta" href="/sign-up">Get Started<ArrowRight size={17} aria-hidden="true" /></a>
        </div>
      </nav>
    </div>
  </header>
}
