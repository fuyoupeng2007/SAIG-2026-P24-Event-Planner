// An original, stylised streetscape, drawn locally with reusable window bays.
const row = (n:number) => Array.from({length:n}, (_,i)=>i)
function Bay({x,y,arch=false}:{x:number,y:number,arch?:boolean}) {
  return <g transform={'translate('+x+' '+y+')'}>
    <path fill="#6e2c20" d="M0 68V15 Q18 -5 36 15 V68Z"/>
    <path stroke="#edb68b" strokeWidth="4" fill="#523533" d={arch?"M3 66V18 A15 15 0 0 1 33 18V66Z":"M3 66V15Q18 5 33 15V66Z"}/>
    <path fill="#b68162" d="M5 18 Q12 10 18 12L5 50Z M21 30H30V61H28Z"/>
    <path stroke="#e0b793" strokeWidth="2" d="M18 11V64M4 28H32M11 30V64M25 30V64"/>
    <path stroke="#5b2d23" fill="#ebc69a" d="M-3 66H39V71H-3ZM-4 16Q17 -7 40 16L38 10Q17 -12 -2 10Z"/>
    <path stroke="#643329" d="M13 0L15 8H21L23 0Z" fill="#f7d6ac"/>
  </g>
}
function Wing({dark=false}:{dark?:boolean}) {
  return <g transform={dark?'matrix(-.85 .23 0 1 284 133)':'matrix(1 .14 0 1 345 134)'}>
    <path fill="#522e2b" d="M0 0L30 -40H410V20Z"/>
    {row(5).map(i=><path key={i} fill="#964333" d={'M'+(50+i*66)+' -25v-30h16v30Z'}/>)}
    <rect width="395" height="390" fill="url(#brick)"/>
    {row(6).map(i=><g key={i} transform={'translate('+(i*65)+' 0)'}>
      <rect x="3" width="4" height="330" fill="#e6a078" opacity=".6"/>
      {[20,126,236].map(y=><Bay key={y} x={15} y={y} arch={y===236}/>)}
      {i%2===0 && <g stroke="#3c2927" fill="none"><path strokeWidth="3" d="M5 171H62V201H5Z"/>
        {row(8).map(j=><path key={j} d={'M'+(8+j*7)+' 171v30q9 -13 0 -22'}/>)}</g>}
    </g>)}
    {[0,104,211,320].map(y=><g key={y} transform={'translate(0 '+y+')'}><rect y="4" width="395" height="10" fill="#6e2c20"/>
    <path d="M0 0H395M0 6H395" stroke="#e3a77e" strokeWidth="4"/></g>)}
    {dark&&<rect width="395" height="400" y="-4" fill="#471e20" opacity=".3"/>}
  </g>
}
export default function Facade(){
  return <svg className="facade" viewBox="0 0 640 520" aria-hidden="true" preserveAspectRatio="xMidYMax slice">
    <defs>
      <pattern id="brick" width="26" height="12" patternUnits="userSpaceOnUse">
        <rect width="26" height="12" fill="#a64d36"/><path fill="#923823" d="M0 0h12v6H0Z"/>
        <path d="M0 0H26M0 6H26M13 0V6M6 6V12M20 6V12" stroke="#e69e75" strokeWidth=".65"/>
      </pattern>
      <linearGradient id="shade"><stop stopColor="#542725" stopOpacity=".8"/><stop offset=".7" stopColor="#e89161" stopOpacity=".2"/><stop offset="1" stopColor="#55251c" stopOpacity=".55"/></linearGradient>
      <linearGradient id="fade" x2="0" y2="1"><stop stopColor="#59231e" stopOpacity="0"/><stop offset="1" stopColor="#441b17"/></linearGradient>
    </defs>
    <circle cx="427" cy="172" r="133" fill="#e9bc77" opacity=".61"/>
    <g stroke="#916340" fill="none" strokeWidth="2"><path d="M82 108q9 -1 15 7q4 -8 14 -10M120 82q11 0 18 9q6 -10 20 -13M510 58q7 0 12 6q6 -9 14 -9"/></g>
    <Wing dark/><Wing/>
    <path d="M273 104Q274 67 306 54L314 32L322 54Q354 67 356 104Z" fill="#433333"/>
    <path d="M314 52V10M293 102Q295 70 314 53Q336 72 336 102M314 54V98" stroke="#bb815c" strokeWidth="3" fill="none"/>
    <rect x="273" y="101" width="82" height="430" fill="url(#brick)"/>
    <rect x="273" y="101" width="82" height="430" fill="url(#shade)"/>
    {[130,238,346].map(y=><g key={y}>
      <path d={'M264 '+(y-19)+'q50 -12 100 0v9q-50 -10 -100 0Z'} fill="#efc38e" stroke="#60241d" strokeWidth="3"/>
      <Bay x={296} y={y} arch/>
      <path d={'M272 '+(y+50)+'q42 9 84 0v26q-42 12 -84 0Z'} stroke="#311e18" strokeWidth="3" fill="#52281e55"/>
      {row(11).map(i=><path key={i} stroke="#35201c" strokeWidth="2" d={'M'+(276+i*7.6)+' '+(51+y+4*Math.sin(i*.31))+'v26l5 -18'}/>)}
    </g>)}
    <path fill="#39241d" d="M289 520V475a25 25 0 0 1 50 0V520"/>
    <rect y="360" width="640" height="160" fill="url(#fade)"/>
  </svg>
}
