import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useState } from "react";
import {
  BookOpen,
  FlaskConical,
  Play,
  BrainCircuit,
  Users,
  Building2,
  ArrowRight,
  CheckCircle2,
  TrendingUp,
  ShieldCheck,
  Target,
  BarChart3,
  RefreshCw,
} from "lucide-react";

const products = [
  {
    name: "Automated Journal",
    icon: BookOpen,
    label: "AUTOMATED JOURNAL",
    title: "Every trade. Automatically tracked.",
    description:
      "Stop wasting time on manual entries. EdgeAura automatically imports your trades, organizes your performance, and helps you understand exactly what's working.",
    features: [
      "Automatic trade imports",
      "Advanced performance analytics",
      "Detailed trade statistics",
      "Multi-account tracking",
    ],
    tag: "Smart trade tracking",
    image: "",
  },
  {
    name: "Backtesting",
    icon: FlaskConical,
    label: "BACKTESTING",
    title: "Test your strategy. Trade with confidence.",
    description:
      "Validate your trading strategies using historical market data. Discover what works, identify weaknesses, and improve your consistency before risking capital.",
    features: [
      "Historical strategy testing",
      "Win rate analysis",
      "Risk-to-reward tracking",
      "Strategy performance reports",
    ],
    tag: "Strategy optimization",
    image: "",
  },
  {
    name: "Trade Replay",
    icon: Play,
    label: "TRADE REPLAY",
    title: "Replay the market. Master your execution.",
    description:
      "Go back in time and replay market movements. Practice your entries, improve your timing, and develop better trading decisions without risking real money.",
    features: [
      "Historical market replay",
      "Practice trade execution",
      "Entry and exit analysis",
      "Performance tracking",
    ],
    tag: "Practice like a professional",
    image: "",
  },
  {
    name: "AI Insights",
    icon: BrainCircuit,
    label: "AI INSIGHTS",
    title: "Your trading data. Smarter decisions.",
    description:
      "Let EdgeAura AI analyze your trading habits, discover hidden patterns, and reveal opportunities to improve your trading performance.",
    features: [
      "AI-powered trade analysis",
      "Behavioral pattern detection",
      "Personalized recommendations",
      "Performance improvement insights",
    ],
    tag: "Powered by AI",
    image: "",
  },
  {
    name: "Spaces",
    icon: Users,
    label: "SPACES",
    title: "Your trading community. All in one place.",
    description:
      "Connect with other traders, share strategies, exchange ideas, and learn from a community focused on becoming better traders.",
    features: [
      "Share trading strategies",
      "Connect with traders",
      "Collaborative workspaces",
      "Community learning",
    ],
    tag: "Trade and grow together",
    image: "",
  },
  {
    name: "Prop Firm Sync",
    icon: Building2,
    label: "PROP FIRM SYNC",
    title: "Pass the challenge. Keep the funded account.",
    description:
      "Track profit targets, daily drawdown, and consistency rules in real time across FTMO, TopStep, Apex, and 12 more. Get warned before you break one.",
    features: [
      "Real-time rule monitoring",
      "Pass-rate forecasting",
      "Multi-account dashboards",
    ],
    tag: "FTMO, TopStep, Apex + 12 more",
    image:
      "https://cdn.prod.website-files.com/630df394ff44d46a174df570/6a1255b73e0ee4b4b4a41fec_Propfirm%20sync.avif",
  },
];

const productEntrances = [
  { x: -22 },
  { y: 20 },
  { x: 22 },
  { scale: 0.96 },
  { y: -18 },
  { x: 15, y: 12 },
];

const iconBounce = { y: [0, -4, 0] };
const bounceTiming = { duration: 2.8, repeat: Infinity, ease: "easeInOut" } as const;

export default function EdgeAuraProducts() {
  const [activeTab, setActiveTab] = useState(5);
  const reducedMotion = useReducedMotion();

  const activeProduct = products[activeTab];
  const ActiveIcon = activeProduct.icon;

  return (
    <section className="w-full overflow-hidden bg-white px-5 py-20 text-[var(--brand-ink)] md:px-10 lg:py-28">
      <div className="mx-auto max-w-7xl">

        {/* Section heading */}
        <div className="mb-12 text-center">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-[var(--brand-canvas)] px-4 py-2 text-sm font-semibold text-[var(--brand-ink)]">
            <span className="h-2 w-2 rounded-full bg-[var(--brand-ink)]" />
            All your tools
          </div>

          <h2 className="text-4xl font-bold tracking-tight md:text-6xl">
            Six products.{" "}
            <span className="text-[var(--brand-accent)]">One hub.</span>
          </h2>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-gray-500 md:text-lg">
            Everything that makes you a better trader — and nothing that
            doesn't.
          </p>
        </div>

        {/* Product tabs */}
        <div className="mb-12 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {products.map((product, index) => {
            const Icon = product.icon;
            const isActive = activeTab === index;

            return (
              <motion.button
                key={product.name}
                type="button"
                aria-pressed={isActive}
                whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                onClick={() => setActiveTab(index)}
                className={`group flex flex-col items-center justify-center gap-3 rounded-2xl border p-5 text-center transition-all duration-300 ${
                  isActive
                    ? "border-[var(--brand-accent)] bg-[var(--brand-canvas)] shadow-md shadow-black/5"
                    : "border-gray-200 bg-white hover:border-[#aaa7b0] hover:bg-[#eeedf1]/50"
                }`}
              >
                <motion.div
                  animate={reducedMotion ? { y: 0 } : iconBounce}
                  transition={{ ...bounceTiming, delay: index * 0.13 }}
                  className={`flex h-12 w-12 items-center justify-center rounded-xl transition-all ${
                    isActive
                      ? "bg-[var(--brand-ink)] text-white"
                      : "bg-[var(--brand-canvas)] text-[var(--brand-accent)] group-hover:bg-[var(--brand-panel)]"
                  }`}
                >
                  <Icon size={24} strokeWidth={1.8} />
                </motion.div>

                <span
                  className={`text-sm font-semibold ${
                    isActive ? "text-[var(--brand-ink)]" : "text-gray-600"
                  }`}
                >
                  {product.name}
                </span>
              </motion.button>
            );
          })}
        </div>

        {/* Active product content */}
        <AnimatePresence initial={false} mode="wait">
        <motion.div
          key={activeTab}
          initial={reducedMotion ? false : { opacity: 0, ...productEntrances[activeTab] }}
          animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
          exit={{ opacity: reducedMotion ? 1 : 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.46, ease: "easeOut" }}
          className="grid items-center gap-12 rounded-3xl border border-gray-100 bg-[var(--brand-canvas)] p-6 md:p-10 lg:grid-cols-2 lg:gap-16 lg:p-14"
        >
          {/* Left content */}
          <div>
            <div className="mb-6 inline-flex items-center gap-2 rounded-full bg-[var(--brand-panel)] px-4 py-2 text-xs font-bold tracking-widest text-[var(--brand-ink)]">
              <ActiveIcon size={16} />
              {activeProduct.label}
            </div>

            <h3 className="max-w-xl text-3xl font-bold leading-tight tracking-tight md:text-5xl">
              {activeProduct.title}
            </h3>

            <p className="mt-6 max-w-xl text-base leading-8 text-gray-500">
              {activeProduct.description}
            </p>

            {/* Features */}
            <div className="mt-8 space-y-4">
              {activeProduct.features.map((feature) => (
                <div
                  key={feature}
                  className="flex items-center gap-3 text-sm font-medium text-gray-700 md:text-base"
                >
                  <CheckCircle2
                    size={20}
                    className="shrink-0 text-[var(--brand-accent)]"
                  />
                  {feature}
                </div>
              ))}
            </div>

            {/* Integration tag */}
            <div className="mt-8 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-panel)] text-[var(--brand-ink)]">
                <ShieldCheck size={21} />
              </div>
              <span className="text-sm font-semibold text-gray-600">
                {activeProduct.tag}
              </span>
            </div>

            {/* Learn more */}
            <button className="mt-10 inline-flex items-center gap-3 rounded-xl bg-[var(--brand-ink)] px-7 py-4 font-semibold text-white shadow-lg shadow-black/10 transition-all hover:-translate-y-1 hover:bg-[var(--brand-hover)]">
              Learn more
              <ArrowRight size={19} />
            </button>
          </div>

          {/* Right visual */}
          <div className="relative">
            <div className="absolute -inset-5 rounded-full bg-purple-200/40 blur-3xl" />

            <div className="relative overflow-hidden rounded-2xl border border-purple-100 bg-white p-3 shadow-xl shadow-purple-100/50">
              {activeProduct.image ? (
                <img
                  src={activeProduct.image}
                  alt="EdgeAura Prop Firm Sync dashboard"
                  className="h-auto w-full rounded-xl object-cover"
                />
              ) : (
                <div className="flex min-h-[360px] flex-col justify-between rounded-xl bg-gradient-to-br from-[#1c1038] via-[#32116b] to-[#6d28d9] p-7 text-white md:min-h-[440px]">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
                        <ActiveIcon size={23} />
                      </div>
                      <span className="font-bold">EdgeAura</span>
                    </div>
                    <span className="rounded-full bg-white/15 px-3 py-1 text-xs">
                      LIVE
                    </span>
                  </div>

                  <div>
                    <p className="text-sm text-purple-200">
                      {activeProduct.name}
                    </p>
                    <h4 className="mt-2 text-3xl font-bold">
                      Trade smarter.
                    </h4>
                    <p className="mt-2 text-sm text-purple-200">
                      Your trading performance, simplified.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { label: "Performance", icon: TrendingUp },
                      { label: "Analytics", icon: BarChart3 },
                      { label: "Smart tracking", icon: RefreshCw },
                      { label: "Risk control", icon: Target },
                    ].map((item) => {
                      const Icon = item.icon;
                      return (
                        <div
                          key={item.label}
                          className="rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur"
                        >
                          <motion.span className="mb-3 block text-purple-200"
                            animate={reducedMotion ? { y: 0 } : iconBounce} transition={bounceTiming}>
                            <Icon size={22} />
                          </motion.span>
                          <p className="text-sm font-medium">{item.label}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Floating badge */}
            <div className="absolute -bottom-5 -left-4 rounded-xl border border-purple-100 bg-white px-5 py-4 shadow-lg md:-left-8">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-purple-100 text-purple-600">
                  <CheckCircle2 size={22} />
                </div>
                <div>
                  <p className="text-xs text-gray-400">EDGEAURA</p>
                  <p className="text-sm font-bold text-gray-800">
                    Built for traders
                  </p>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
        </AnimatePresence>

      </div>
    </section>
  );
}
