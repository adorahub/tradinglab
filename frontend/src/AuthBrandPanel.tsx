import { ShieldCheck, Sparkles } from 'lucide-react'

export default function AuthBrandPanel() {
  return (
    <section className="hidden lg:flex flex-col justify-between p-10 xl:p-14 bg-[var(--brand-panel)] relative overflow-hidden">

      {/* Background decorations */}
      <div className="absolute -top-32 -left-32 w-[450px] h-[450px] rounded-full border border-[#d9d8df]" />
      <div className="absolute top-20 right-[-150px] w-[400px] h-[400px] rounded-full bg-[#e5e3e9] blur-2xl" />
      <div className="absolute bottom-[-180px] left-[-100px] w-[450px] h-[450px] rounded-full bg-[#e2e0e7] blur-3xl" />

      {/* Logo */}
      <a href="/" className="relative z-10 flex w-fit items-center gap-3">
        <div className="w-11 h-11 bg-[var(--brand-ink)] rounded-2xl flex items-center justify-center">
          <Sparkles size={23} className="text-white" />
        </div>
        <span className="text-[23px] font-bold tracking-tight">
          EdgeAura
        </span>
      </a>

      {/* Center Content */}
      <div className="relative z-10 max-w-[550px] mx-auto w-full">

        {/* Dashboard Preview */}
        <div className="bg-white/80 backdrop-blur-xl border border-white rounded-[28px] p-5 xl:p-7 shadow-[0_20px_60px_rgba(0,0,0,0.05)]">

          <div className="flex justify-between items-center mb-7">
            <div>
              <p className="text-[10px] uppercase tracking-[2px] text-[#88858e] font-semibold">
                Performance overview · Sample data
              </p>
              <h3 className="text-3xl font-bold mt-2 tracking-tight">
                $58,668
              </h3>
              <div className="flex items-center gap-1 mt-2 text-[11px] text-[#777]">
                <span className="text-[#333] font-semibold">↑ 12.9%</span>
                <span>compared to last month</span>
              </div>
            </div>

            <div className="px-4 py-2 rounded-xl border border-[#e9e8eb] text-xs font-medium">
              All trades
            </div>
          </div>

          {/* Chart */}
          <div className="relative h-[190px] w-full border-b border-[#e9e8eb]">

            <div className="absolute inset-0 flex flex-col justify-between">
              {[0, 1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="w-full border-t border-dashed border-[#e9e8eb]"
                />
              ))}
            </div>

            <svg
              viewBox="0 0 500 180"
              className="absolute inset-0 w-full h-full overflow-visible"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="auth-preview-chart-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#77727f" stopOpacity=".2" />
                  <stop offset="100%" stopColor="#77727f" stopOpacity="0" />
                </linearGradient>
              </defs>

              <path
                d="M0 135 L45 105 L90 110 L130 75 L170 80 L210 112 L255 42 L290 60 L330 35 L375 65 L420 85 L465 45 L500 55 L500 180 L0 180 Z"
                fill="url(#auth-preview-chart-fill)"
              />

              <path
                d="M0 135 L45 105 L90 110 L130 75 L170 80 L210 112 L255 42 L290 60 L330 35 L375 65 L420 85 L465 45 L500 55"
                fill="none"
                stroke="#29272d"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              <circle cx="330" cy="35" r="6" fill="#29272d" />
              <circle cx="330" cy="35" r="11" fill="#29272d" opacity=".12" />
            </svg>
          </div>

          <div className="flex justify-between text-[10px] text-[#929098] mt-3">
            <span>Jul 2026</span>
            <span>Aug 2026</span>
          </div>

          {/* Bottom Statistics */}
          <div className="grid grid-cols-2 gap-3 mt-7">
            <div className="bg-[#f3f2f5] rounded-2xl p-4">
              <p className="text-[10px] text-[#88858e]">Net P&L</p>
              <p className="text-xl font-bold mt-1">$24,890</p>
              <p className="text-[10px] text-[#555] mt-1">
                +8.4% this month
              </p>
            </div>

            <div className="bg-[#f3f2f5] rounded-2xl p-4">
              <p className="text-[10px] text-[#88858e]">Win rate</p>
              <p className="text-xl font-bold mt-1">32.8%</p>
              <p className="text-[10px] text-[#555] mt-1">
                +4.2% this month
              </p>
            </div>
          </div>
        </div>

        {/* Promotional Text */}
        <div className="text-center mt-10 px-5">
          <div className="inline-flex items-center gap-2 bg-white border border-[#e5e3e8] px-4 py-2 rounded-full text-[10px] uppercase tracking-[1.5px] font-semibold mb-5">
            <Sparkles size={13} />
            Trading journal and analytics
          </div>

          <h2 className="text-3xl xl:text-[40px] font-bold leading-[1.15] tracking-tight">
            Analyze your trades
            <br />
            Build a better process
          </h2>

          <p className="text-[#85828c] text-sm leading-7 mt-5 max-w-[420px] mx-auto">
            Review performance, track your setups, and prepare for your next trading session.
          </p>

        </div>
      </div>

      {/* Footer */}
      <div className="relative z-10 flex justify-between items-center text-[11px] text-[#96939d]">
        <span>© 2026 EdgeAura. All rights reserved.</span>
        <span className="flex items-center gap-2">
          <ShieldCheck size={14} />
          Secure platform
        </span>
      </div>
    </section>
  )
}
