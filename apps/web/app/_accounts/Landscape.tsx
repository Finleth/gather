export function Landscape() {
  return <svg className="auth-landscape" viewBox="0 0 440 440" aria-hidden="true" fill="none">
    <defs>
      <linearGradient id="sky" x2="0" y2="1">
        <stop stopColor="#e7eee3" />
        <stop offset=".47" stopColor="#fbebcd" />
      </linearGradient>
      <g id="fir">
        <path d="M0 0l-9 23 5-2-10 20 6-2-11 24 19-6 19 6L8 39l6 2L4 21l5 2Z" />
        <path d="M0 40v34" stroke="currentColor" strokeWidth="3" />
      </g>
      <path id="bird" d="M0 0q6 0 9 5 1-6 8-8" stroke="#536e62" strokeWidth="1.6" strokeLinecap="round" />
    </defs>
    <path fill="url(#sky)" d="M0 0h440v440H0z" />
    <circle cx="321" cy="104" r="52" fill="#e8ac78" />
    <path fill="#fff6df" d="M239 103q5-6 22-6 9-16 29-7 18-2 21 8 21-1 26 5zm123-32q3-5 16-4 9-12 23-6 10-2 15 6 18-1 24 4z" />
    <use href="#bird" x="139" y="75" />
    <use href="#bird" x="167" y="58" />
    <use href="#bird" transform="translate(176 86) scale(.7)" />
    <path fill="#c4cfb6" d="M0 159 54 119Q67 110 82 120L135 153 191 128Q207 118 225 126L278 151 364 116Q383 110 440 148V295H0Z" />
    <path fill="#a5baa1" d="M0 132C66 124 112 184 188 181S329 124 440 113V293H0Z" />
    <path fill="#829f87" d="M0 142Q41 145 114 178T261 205Q340 161 440 168V297H0Z" />
    <path fill="#678b79" d="M0 183Q49 167 160 222T440 178V291H0Z" />
    <g fill="#567969" color="#567969">
      <use href="#fir" transform="translate(132 185) scale(.82)" />
      <use href="#fir" transform="translate(156 176)" />
      <use href="#fir" transform="translate(277 164) scale(1.1)" />
      <use href="#fir" transform="translate(300 177)" />
      <use href="#fir" transform="translate(324 162)" />
    </g>
    <path fill="#aabc8d" d="M0 255Q216 213 440 228V440H0Z" />
    <g transform="translate(176 176)">
      <path fill="#e1be91" d="M34 26h60v38H34z" />
      <path fill="#fff6df" d="M0 66V27L24 5l24 22v39z" />
      <path fill="#a65e44" d="M24 4h48l27 25H47z" />
      <path fill="#884f3c" d="M-5 29 24 1l28 28h-7L24 9 3 29Z" />
      <path fill="#fff6df" d="M16 11v-26h16v26z" />
      <path fill="#405f54" d="m13-14 11-26 11 26zM21 1v-7a3 3 0 0 1 6 0v7zM17 66V49a7 7 0 0 1 14 0v17z" />
      <path stroke="#405f54" strokeWidth="2" d="M24-36v-15m-5 5h10" />
      <circle cx="24" cy="26" r="4" fill="#d08d61" />
      <path stroke="#805d4a" strokeWidth="5" d="M59 40v10m12-10v10m12-10v10" />
    </g>
    <path fill="#90aa77" d="M0 250Q154 230 276 252T440 234V440H0Z" />
    <path fill="#658962" d="M0 225Q94 219 236 288T440 309V440H0Z" />
    <path fill="#567d64" d="M440 233Q354 246 197 314T0 322V440H440Z" />
    <path fill="#f2d29d" d="M197 241q-71 17 23 30c155 24-209 48-99 169h149C68 362 424 294 226 268q-85-11-21-27Z" />
    <g color="#375f53" fill="#375f53">
      <use href="#fir" transform="translate(53 130) scale(2.3)" />
      <use href="#fir" transform="translate(100 189) scale(1.6)" />
      <use href="#fir" transform="translate(410 135) scale(2.6)" />
      <use href="#fir" transform="translate(361 223) scale(1.5)" />
    </g>
    <path fill="#375f53" d="M0 250Q102 270 209 320 115 333 0 408zm440 33Q347 283 248 352q142 7 192 63z" />
    <path fill="#284c43" d="M0 320q80-4 165 120H0zm440 8Q334 345 243 440h197z" />
    <path stroke="#e2b371" strokeWidth="4" strokeLinecap="round" d="m44 379 2-6m13 12 4-4m288 28 1-5m29-34 3-7m11 20 4-6M85 414l1-4m14 7 2-3" />
  </svg>;
}
