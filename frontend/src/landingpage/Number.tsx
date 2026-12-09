import { animate, motion, useInView, useReducedMotion } from "framer-motion";
import { Fragment, useEffect, useRef, useState } from "react";

const brokers = [
  { initials: "IB", name: "Interactive Brokers", color: "#B3262D" },
  { initials: "FT", name: "FTMO", color: "#0875D1" },
  { initials: "AP", name: "Apex", color: "#7435C9" },
  { initials: "TS", name: "TradeStation", color: "#29445B" },
  { initials: "NT", name: "NinjaTrader", color: "#B32635" },
  { initials: "rh", name: "Robinhood", color: "#078D31" },
  { initials: "TS", name: "TopStep", color: "#7137BD" },
];

const brokerPairs = Array.from({ length: Math.ceil(brokers.length / 2) }, (_, index) =>
  brokers.slice(index * 2, index * 2 + 2)
);

const stats = [
  { value: 20.2, decimals: 1, suffix: "B", label: "Trades journaled" },
  { value: 100, decimals: 0, suffix: "K+", label: "Traders trust us" },
  { value: 500, decimals: 0, suffix: "+", label: "Brokers connected" },
];

const countDuration = 2.4;

export default function EdgeAuraTrustSection() {
  const reducedMotion = useReducedMotion();
  const statsRef = useRef<HTMLDivElement>(null);
  const statsVisible = useInView(statsRef, { once: true, amount: 0.3 });
  const [progress, setProgress] = useState(0);
  const countProgress = reducedMotion ? 1 : progress;

  useEffect(() => {
    if (!statsVisible || reducedMotion) return;
    const animation = animate(0, 1, {
      duration: countDuration,
      ease: [0.2, 0, 0.35, 1],
      onUpdate: setProgress,
    });
    return () => animation.stop();
  }, [statsVisible, reducedMotion]);

  return (
    <section className="my-10 w-full bg-white text-[var(--brand-accent)] md:my-16">
      {/* Trust statistics */}
      <div ref={statsRef} className="border-y border-gray-200">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-6 py-8">
          {stats.map(({ value, decimals, suffix, label }) => (
            <Fragment key={label}>
              <div className="flex items-center gap-3">
                <span className="text-4xl font-bold tracking-tight tabular-nums">
                  <span className="sr-only">{value.toFixed(decimals)}{suffix}</span>
                  <span aria-hidden="true">{(value * countProgress).toFixed(decimals)}{suffix}</span>
                </span>
                <span className="text-base font-medium whitespace-nowrap">
                  {label}
                </span>
              </div>

              <div className="hidden h-10 w-px bg-gray-200 lg:block" />
            </Fragment>
          ))}

          <div className="flex items-center gap-3">
            <span className="text-4xl font-bold tabular-nums">
              <span className="sr-only">4.8 out of 5</span>
              <span aria-hidden="true">{(4.8 * countProgress).toFixed(1)}</span>
            </span>
            <div className="flex flex-col">
              <span className="flex text-xl tracking-tight text-amber-500" aria-hidden="true">
                {[0, 1, 2, 3, 4].map(index => (
                  <span key={index} className="relative text-gray-300">
                    ☆
                    <motion.span
                      className="absolute inset-0 text-amber-500"
                      initial={reducedMotion ? false : { opacity: 0, scale: 0.6 }}
                      animate={reducedMotion || statsVisible ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.6 }}
                      transition={reducedMotion ? { duration: 0 } : {
                        delay: countDuration + index * 0.28,
                        duration: 0.24,
                        ease: "easeOut",
                      }}
                    >
                      ★
                    </motion.span>
                  </span>
                ))}
              </span>
              <span className="text-sm font-medium">Trustpilot</span>
            </div>
          </div>
        </div>
      </div>

      {/* Broker integrations */}
      <div className="border-b border-gray-100">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-7 gap-y-5 px-6 py-8 lg:justify-between">
          <span className="text-sm font-medium uppercase tracking-wide text-gray-400">
            Auto-syncs with
          </span>

          {brokerPairs.map((pair, pairIndex) => (
            <div key={pair[0].name} className="flex max-w-full items-center gap-[20px]">
              {pair.map((broker, index) => {
                const direction = index === 0 ? 1 : -1;
                return (
                  <motion.div
                    key={broker.name}
                    className="flex items-center gap-2 whitespace-nowrap rounded-full border border-gray-200 bg-white py-1 pl-1 pr-2.5"
                    animate={reducedMotion ? { x: 0, y: 0 } : {
                      x: pair.length === 2 ? [0, 10 * direction, -7 * direction, 0] : [0, 6, -6, 0],
                      y: [0, -5, 2, 0],
                    }}
                    transition={reducedMotion ? { duration: 0 } : {
                      duration: 3,
                      delay: pairIndex * 0.25,
                      times: [0, 0.44, 0.72, 1],
                      ease: ["easeIn", "easeOut", "easeInOut"],
                      repeat: Infinity,
                    }}
                  >
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{ backgroundColor: broker.color }}
                    >
                      {broker.initials}
                    </span>
                    <span className="text-sm font-medium text-[var(--brand-accent)]">{broker.name}</span>
                  </motion.div>
                );
              })}
            </div>
          ))}

          <span className="text-sm font-medium text-gray-400">
            + 493 more
          </span>
        </div>
      </div>

      {/* Bottom label */}
      <div className="flex justify-center py-16">
        <div className="flex items-center gap-3 text-xl font-medium text-[var(--brand-muted)]">
          <span className="h-2 w-2 rounded-full bg-[var(--brand-accent)]" />
          All your tools
        </div>
      </div>
    </section>
  );
}
