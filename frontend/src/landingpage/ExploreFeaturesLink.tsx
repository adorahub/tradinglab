// From Uiverse.io by StealthWorm - https://uiverse.io/StealthWorm/spotty-horse-48
// MIT License, Copyright (c) StealthWorm (thierry)

import './explore-features-link.css'

export default function ExploreFeaturesLink() {
  return (
    <a className="explore-features-link" href="/features">
      <strong>Explore features</strong>
      <span className="explore-features-stars-viewport" aria-hidden="true">
        <span className="explore-features-stars" />
      </span>
      <span className="explore-features-glow" aria-hidden="true">
        <span />
        <span />
      </span>
    </a>
  )
}
