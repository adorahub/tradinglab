import { motion, useMotionValueEvent, useReducedMotion, useScroll } from 'framer-motion'
import { ArrowUp } from 'lucide-react'
import { useRef, useState } from 'react'
import LandingMenu from './LandingMenu'
import HeroImage from './HeroImage'
import ExploreFeaturesLink from './ExploreFeaturesLink'
import EdgeAuraTrustSection from './Number'
import EdgeAuraProducts from './Six'
import './landing-page.css'

const LandingPage = () => {
  const reducedMotion = useReducedMotion()
  const [showBackToTop, setShowBackToTop] = useState(false)
  const pageStart = useRef<HTMLDivElement>(null)
  const { scrollY, scrollYProgress } = useScroll()
  useMotionValueEvent(scrollY, 'change', position => setShowBackToTop(position > 240))

  return (
    <div className="landing-shell" ref={pageStart} tabIndex={-1}>
      <LandingMenu scrollProgress={scrollYProgress} />
      <div className="landing-scroll-track" aria-hidden="true">
        <motion.div className="landing-scroll-progress" style={{ scaleX: scrollYProgress }} />
      </div>
      {showBackToTop && (
        <button type="button" className="landing-back-to-top" aria-label="Back to top" onClick={() => {
          pageStart.current?.focus({ preventScroll: true })
          window.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' })
        }}>
          <ArrowUp size={22} aria-hidden="true" />
        </button>
      )}
      <div className="public-site landing-page">
        <section className="public-hero" aria-labelledby="landing-hero-heading">
          <motion.div
            className="public-hero-copy"
            initial={reducedMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reducedMotion ? 0 : 1.1, ease: 'easeOut' }}
          >
            <motion.h1
              id="landing-hero-heading"
              initial={reducedMotion ? false : { scaleX: 1, scaleY: 1 }}
              animate={reducedMotion ? { scaleX: 1, scaleY: 1 } : { scaleX: [1, 1.1, 1], scaleY: [1, 1.05, 1] }}
              transition={{ duration: reducedMotion ? 0 : 1.4, times: [0, 0.42, 1], ease: 'easeInOut' }}
              style={{ transformOrigin: 'left center' }}
            >
              Your Trading Journal and Trade Tracker
            </motion.h1>
            <p>
              The AI trading journal that knows your trades, builds your game plan, and reviews every session automatically while you focus on the next one.
              {' '}Trusted by <strong>100K+ traders.</strong>
            </p>
            <div className="public-actions">
              <ExploreFeaturesLink />
              <a className="public-button public-outline" href="/#overview">Open demo</a>
            </div>
          </motion.div>
          <HeroImage />
        </section>

        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 'some' }}
          transition={{ duration: reducedMotion ? 0 : 0.85, ease: 'easeOut' }}
        >
          <EdgeAuraTrustSection />
        </motion.div>

        <EdgeAuraProducts />

        {/* <div> tea m of agent that works for you </div> */}
        <section id="pricing" aria-labelledby="landing-pricing-heading" className="public-section">
          <h2 id="landing-pricing-heading">Pricing</h2>
          <p>Explore the demo workspace for free.</p>
          <a href="/#overview">Try the demo</a>
        </section>
      </div>
    </div>
  )
}

export default LandingPage
