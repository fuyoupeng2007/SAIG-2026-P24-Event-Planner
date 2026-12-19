import {day,stamp,duration,timeSpan,scheduleInfo,type Setup,type PosterField} from './eventPlan'

export function posterDefaults(s:Setup,n:number):Record<PosterField,string>{
 const multi=!!s.extraSessions?.length
 const {end,label}=scheduleInfo(s)
 const range=day(s)===end?day(s):day(s).slice(0,4)===end.slice(0,4)?day(s).slice(5)+' – '+end.slice(5):day(s).slice(2)+'–'+end.slice(2)
 const header=['江 岸   /   城 市 文 化 计 划','江 岸    /    城 市 文 化 计 划','','江岸城市文化计划','江岸  /  城市文化计划'][n]
 return {title:s.theme,header,seal:'江岸',
  tag:multi?label:'JIANG’AN'+(n?'    /    ':'     •     ')+duration(s)+' MIN',
  date:multi?range:day(s),hours:multi?'首场 '+stamp(s,0):timeSpan(s,0,duration(s),' – '),venue:s.venue,
  fee:'免费入场',seats:'限 '+s.limit+' 人',signup:'现场报名台领票'}
}

export type PosterZone={key:PosterField,x:number,y:number,w:number,h:number}

// 绘制与点选共用同一组尺寸，选框由界面绘制，不进入导出的图片。
export function poster(s:Setup,canvas:HTMLCanvasElement,n=s.style??0){
 const c=canvas.getContext('2d')!
 const zones:PosterZone[]=[]
 const value={...posterDefaults(s,n),...s.posterText}
 const ink0='#3c234d',cream0='#fae7bd'
 function text(fields:PosterField|PosterField[],x:number,y:number,size:number,color:string,max:number,serif=false,sep='',literal?:string){
  const keys=Array.isArray(fields)?fields:[fields]
  const parts=keys.map(k=>literal??value[k])
  const line=parts.join(sep)
  const face=serif?'Georgia, SimSun, serif':'"Microsoft YaHei", sans-serif'
  c.font='bold '+size+'px '+face
  // 长文案先适度缩小字号并保持垂直居中，尽量保留汉字的自然比例。
  const ratio=max/c.measureText(line).width
  if(ratio<.8&&keys[0]!=='title'){
   const fitted=Math.max(24,Math.round(size*ratio/.8))
   y-=(size-fitted)*.39
   size=fitted
   c.font='bold '+size+'px '+face
  }
  c.fillStyle=color
  c.fillText(line,x,y,max)
  if(canvas.width!==1200)return
  const width=c.measureText(line).width
  const scale=Math.min(1,max/(width||1))
  let left=x-(c.textAlign==='center'?width*scale/2:0)
  const gap=c.measureText(sep).width*scale
  keys.forEach((key,i)=>{
    const w=c.measureText(parts[i]).width*scale
    const previous=zones.at(-1)
    if(previous?.key===key){
      previous.w=Math.max(previous.w,w+18)
      previous.h=y+size*.26+8-previous.y
    }else zones.push({key,x:left-9,y:y-size-8,w:w+18,h:size*1.26+16})
    left+=w+gap
  })
 }
 function title(y:number,color:string,serif=false){
  const chars=Array.from(value.title)
  const split=chars.length>9?Math.ceil(chars.length/2):0
  const lines=split?[chars.slice(0,split).join(''),chars.slice(split).join('')]:[value.title]
  const size=split?[135,108,88,108,96][n]:n===0?135:n===2?118:142
  const spacing=[150,119,104,119,110][n]
  lines.forEach((line,i)=>text('title',n?74:68,y+(split?(i-.5)*spacing:0),size,color,1052,serif,'',line))
 }
 const footer:PosterField[]=['fee','seats','signup']
 const slash='    /    '
 const schedule:PosterField[]=['date','hours']
 c.save()
 if(n===0){
  c.fillStyle=cream0;c.fillRect(0,0,1200,1600)
  text('header',76,103,37,ink0,590)
  text('tag',699,103,34,ink0,425)
  c.fillStyle=ink0;c.fillRect(76,152,1048,4)
  title(373,ink0)
  c.fillStyle='#ef5b38';c.beginPath();c.arc(814,781,281,0,Math.PI*2);c.fill()
  c.fillStyle='#3c234d';c.fillRect(0,1040,1200,560)
  for(let i=0;i<7;i++){
    const x=i*188-40,y=[769,681,812,730,883,813,720][i]
    c.fillStyle='#3c234d';c.fillRect(x,y,190,1100-y)
    c.beginPath();c.moveTo(x,y);c.lineTo(x+95,y-79);c.lineTo(x+190,y);c.fill()
    c.strokeStyle='#fae7bd';c.lineWidth=5;c.strokeRect(x+8,y+2,174,350)
    for(let j=0;j<3;j++)for(let r=0;r<2;r++){
      const xx=x+35+45*j, yy=y+64+r*99
      c.fillStyle=(j+r+i)%4===0?'#ef5b38':'#fae7bd'
      c.beginPath();c.arc(xx,yy,14,Math.PI,Math.PI*2);c.lineTo(xx+14,yy+50);c.lineTo(xx-14,yy+50);c.fill()
    }
  }
  c.fillStyle='#3c234d';c.fillRect(0,1060,1200,540)
  text(schedule,73,1192,65,cream0,1040,false,'   /   ')
  text('venue',73,1305,51,cream0,1040)
  c.fillStyle='#ef5b38';c.fillRect(75,1390,1050,120)
  text(footer,117,1469,46,'#30183a',960,false,slash)
  c.restore()
  return zones
 }
 const W=1200,H=1600,pi=Math.PI
 function rect(x:number,y:number,w:number,h:number,color:string){c.fillStyle=color;c.fillRect(x,y,w,h)}
 function disc(x:number,y:number,r:number,color:string){c.beginPath();c.arc(x,y,r,0,2*pi);c.fillStyle=color;c.fill()}
 function path(d:string,color:string,width=0){
  const p=new Path2D(d)
  if(width){c.strokeStyle=color;c.lineWidth=width;c.stroke(p)}
  else {c.fillStyle=color;c.fill(p)}
 }
 const paper='#fff3d7'
 if(n===1){
  const ink='#071f43',blue='#1f58bd',sky='#8ee7ea',moon='#ffcd6b'
  rect(0,0,W,H,ink)
  text('header',76,103,35,sky,622)
  text('tag',742,103,35,sky,382)
  title(315,paper)
  disc(840,714,239,moon)
  for(let i=0;i<41;i++){
    const x=(i*197)%1200,y=452+(i*31)%285
    if(Math.hypot(x-840,y-714)>252)disc(x,y,i%4===0?4:2,sky)
  }
  for(let i=0;i<24;i++){
    const x=i*54-20,y=824-(i*53%145)
    rect(x,y,61,920-y,blue)
    for(let j=0;j<3;j++)rect(x+9,y+12+j*23,28,5,j===1?moon:sky)
  }
  path('M0 872 H1200 V950 H0Z',ink)
  for(const x of [215,925]){
   rect(x-13,586,26,368,sky)
   rect(x-7,617,14,296,ink)
  }
  path('M-40 818 Q115 761 215 601 Q560 994 925 601 Q1057 768 1240 801',sky,9)
  for(let i=0;i<31;i++){
    const t=i/30
    rect(215+710*t,601+785*t*(1-t),3,260-785*t*(1-t),sky)
  }
  rect(0,856,W,16,sky)
  for(let i=0;i<11;i++){
    const y=943+i*19
    path('M-20 '+y+' q160 -25 320 0 t320 0 t320 0 t320 0',i%4===0?sky:blue,5)
    rect(760+(i*27)%52,y-3,145-i*8,6,moon)
  }
  text('date',76,1264,84,paper,531);text('hours',681,1264,65,moon,442)
  text('venue',76,1377,51,paper,1040)
  rect(76,1442,1048,3,sky);text(footer,76,1525,46,sky,1040,false,slash)
 }else if(n===2){
  const pine='#113f37',sage='#77a695',gold='#b67939'
  rect(0,0,W,H,'#f8f2df')
  rect(58,60,1084,1480,pine);rect(62,64,1076,1472,'#f8f2df')
  disc(600,505,368,pine);disc(600,505,353,'#c2d5be')
  c.save();c.beginPath();c.arc(600,505,353,0,pi*2);c.clip()
  disc(735,400,144,paper)
  path('M120 640 Q300 390 460 513 T1040 458 V920 H120Z',sage)
  path('M110 538 Q365 764 624 632 T1040 595 V924 H110Z',pine)
  for(let i=0;i<17;i++)rect(340+(i*137)%335,692+i*9,55+(i*31)%150,2,'#add1b5')
  c.restore()
  for(let k=0;k<2;k++){
    c.save();c.translate(k?1038:149,k?880:757);c.scale(k?-0.73:1,k?.73:1);c.rotate(.22)
    for(let j=0;j<5;j++){
      rect(0,-j*112,11,-109,pine)
      c.save();c.translate(4,-j*112-85)
      for(let m=0;m<3;m++){
        c.rotate(.52)
        path('M0 0 Q-16 -88 22 -153 Q22 -61 0 0',m===2?pine:sage)
      }
      c.restore()
    }c.restore()
  }
  rect(1010,122,72,136,'#ab3c2a')
  const seal=Array.from(value.seal)
  seal.forEach((v,i)=>text('seal',1022,seal.length===1?206:177+58*i,48,paper,50,true,'',v))
  c.textAlign='center';text('tag',600,943,31,gold,870,true);c.textAlign='start'
  title(1094,pine,true)
  rect(101,1202,998,3,pine)
  text(schedule,104,1298,67,pine,986,true,'    ·    ')
  text('venue',104,1383,46,pine,986,true)
  text(footer,104,1482,42,gold,986,false,slash)
 }else if(n===3){
  const blue='#2830b4',pink='#fba8c5',orange='#ff572e',cream='#fff7df'
  rect(0,0,W,H,cream)
  rect(0,0,1200,115,blue);text('header',66,79,45,cream,624);text('tag',733,76,35,cream,405)
  rect(72,184,1056,626,pink)
  for(let i=0;i<4;i++)for(let j=0;j<4;j++)if((i+j)%2===0)rect(72+i*78,184+j*78,78,78,blue)
  for(let i=0;i<12;i++){
    const a=2*pi*i/12
    disc(550+180*Math.cos(a),508+180*Math.sin(a),78,orange)
  }
  disc(550,508,115,cream);disc(550,508,72,blue)
  for(let i=0;i<5;i++){
    c.beginPath();c.arc(1020,539,246-i*42,pi,1.5*pi);c.strokeStyle=i%2?cream:blue;c.lineWidth=28;c.stroke()
  }
  path('M80 768 L196 518 L325 768Z',blue)
  c.save();c.translate(924,714);c.rotate(-.13)
  rect(-206,-82,412,164,'#ebe95c')
  text('seats',-161,32,87,blue,322);c.restore()
  // 旋转的名额贴纸在画布上以整个色块为点击区域。
  if(canvas.width===1200)zones[zones.length-1]={key:'seats',x:710,y:610,w:428,h:206}
  title(1008,blue)
  rect(72,1136,1056,122,orange)
  text(schedule,96,1220,66,cream,1000,false,'  /  ')
  text('venue',73,1370,52,blue,1040)
  text(['fee','signup'],73,1494,49,blue,757,false,'    ＋    ')
  for(let i=0;i<7;i++)disc(870+39*i,1472,14,orange)
 }else{
  const brick='#a22e25',black='#27251f',cream='#f2e1c6'
  rect(0,0,W,H,cream)
  text('header',70,102,42,black,625,true)
  text('tag',765,101,38,brick,360,true)
  rect(72,140,1056,8,black);rect(72,159,1056,2,black)
  title(319,brick,true)
  rect(72,444,1056,668,brick)
  c.save();c.beginPath();c.rect(72,444,1056,668);c.clip()
  for(let row=0;row<28;row++)for(let j=0;j<13;j++){
    c.strokeStyle='#c9654c';c.lineWidth=2;c.strokeRect(72+94*j-row%2*47,444+row*24,94,24)
  }
  for(let i=0;i<3;i++){
    const x=261+i*339,y=710
    for(const [r,col] of [[145,cream],[133,brick],[121,cream],[108,black]] as const){
      disc(x,y,r,col);rect(x-r,y,2*r,352,col)
    }
    for(let j=1;j<=7;j++){
      const a=pi*j/8
      path('M'+x+' '+y+' l'+(Math.cos(a)*105)+' '+(-Math.sin(a)*105),cream,5)
    }
    rect(x-109,y-3,218,9,cream)
    for(let j=-1;j<=1;j++)rect(x+52*j-3,y,6,344,cream)
    for(let j=1;j<=3;j++)rect(x-109,y+85*j,218,6,cream)
    rect(x-141,1050,282,20,cream)
  }c.restore()
  text('date',73,1263,114,black,596,true);text('hours',702,1255,75,brick,423,true)
  text('venue',73,1368,55,black,1052,true)
  rect(72,1423,1056,6,black);text(footer,76,1512,48,brick,1040,false,slash)
 }
 c.restore()
 return zones
}
