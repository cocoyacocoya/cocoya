/* test 8.41: 크리스탈 주사위 (사용자 제공 standalone 디자인/애니메이션 이식, 값 10/20/30/50/60) */

(function(){
'use strict';

/* =====================================================================
   0. 작은 수학 유틸
   ===================================================================== */
var V = {
  add: function(a,b){ return [a[0]+b[0], a[1]+b[1], a[2]+b[2]]; },
  sub: function(a,b){ return [a[0]-b[0], a[1]-b[1], a[2]-b[2]]; },
  mul: function(a,s){ return [a[0]*s, a[1]*s, a[2]*s]; },
  dot: function(a,b){ return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]; },
  cross: function(a,b){ return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]; },
  len: function(a){ return Math.hypot(a[0], a[1], a[2]); },
  norm: function(a){ var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0]/l, a[1]/l, a[2]/l]; }
};
function clamp(x, a, b){ return Math.min(b, Math.max(a, x)); }
function easeInOutCubic(t){ return t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2; }
function mulberry32(seed){
  var a = seed >>> 0;
  return function(){
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---- quaternion [x,y,z,w] ---- */
function qAxisAngle(ax, ang){
  var h = ang / 2, s = Math.sin(h);
  var l = Math.hypot(ax[0], ax[1], ax[2]) || 1;
  return [ax[0]/l*s, ax[1]/l*s, ax[2]/l*s, Math.cos(h)];
}
function qMul(a, b){
  var ax=a[0], ay=a[1], az=a[2], aw=a[3], bx=b[0], by=b[1], bz=b[2], bw=b[3];
  return [
    aw*bx + ax*bw + ay*bz - az*by,
    aw*by - ax*bz + ay*bw + az*bx,
    aw*bz + ax*by - ay*bx + az*bw,
    aw*bw - ax*bx - ay*by - az*bz
  ];
}
function qNorm(q){
  var l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0]/l, q[1]/l, q[2]/l, q[3]/l];
}
function qSlerp(a, b, t){
  var bx=b[0], by=b[1], bz=b[2], bw=b[3];
  var cos = a[0]*bx + a[1]*by + a[2]*bz + a[3]*bw;
  if (cos < 0){ cos = -cos; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  if (cos > 0.9995){
    return qNorm([a[0]+(bx-a[0])*t, a[1]+(by-a[1])*t, a[2]+(bz-a[2])*t, a[3]+(bw-a[3])*t]);
  }
  var th = Math.acos(cos), s = Math.sin(th);
  var wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
  return [a[0]*wa + bx*wb, a[1]*wa + by*wb, a[2]*wa + bz*wb, a[3]*wa + bw*wb];
}
function qRotate(q, v){
  var qx=q[0], qy=q[1], qz=q[2], qw=q[3];
  var tx = 2*(qy*v[2] - qz*v[1]);
  var ty = 2*(qz*v[0] - qx*v[2]);
  var tz = 2*(qx*v[1] - qy*v[0]);
  return [
    v[0] + qw*tx + (qy*tz - qz*ty),
    v[1] + qw*ty + (qz*tx - qx*tz),
    v[2] + qw*tz + (qx*ty - qy*tx)
  ];
}
function qFromMat3(m){
  var m00=m[0][0], m01=m[0][1], m02=m[0][2],
      m10=m[1][0], m11=m[1][1], m12=m[1][2],
      m20=m[2][0], m21=m[2][1], m22=m[2][2];
  var tr = m00 + m11 + m22, x, y, z, w, s;
  if (tr > 0){ s = Math.sqrt(tr + 1) * 2; w = 0.25*s; x = (m21-m12)/s; y = (m02-m20)/s; z = (m10-m01)/s; }
  else if (m00 > m11 && m00 > m22){ s = Math.sqrt(1 + m00 - m11 - m22) * 2; w = (m21-m12)/s; x = 0.25*s; y = (m01+m10)/s; z = (m02+m20)/s; }
  else if (m11 > m22){ s = Math.sqrt(1 + m11 - m00 - m22) * 2; w = (m02-m20)/s; x = (m01+m10)/s; y = 0.25*s; z = (m12+m21)/s; }
  else { s = Math.sqrt(1 + m22 - m00 - m11) * 2; w = (m10-m01)/s; x = (m02+m20)/s; y = (m12+m21)/s; z = 0.25*s; }
  return qNorm([x, y, z, w]);
}

/* ---- column-major mat4 ---- */
function m4Perspective(fovy, aspect, near, far){
  var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  return new Float32Array([
    f/aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far+near)*nf, -1,
    0, 0, 2*far*near*nf, 0
  ]);
}
function m4LookAt(eye, target, up){
  var z = V.norm(V.sub(eye, target));
  var x = V.norm(V.cross(up, z));
  var y = V.cross(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -V.dot(x, eye), -V.dot(y, eye), -V.dot(z, eye), 1
  ]);
}
function m4Mul(a, b){
  var o = new Float32Array(16);
  for (var c = 0; c < 4; c++){
    for (var r = 0; r < 4; r++){
      o[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3];
    }
  }
  return o;
}
function m4FromQuat(q, t){
  var x=q[0], y=q[1], z=q[2], w=q[3];
  var x2=x+x, y2=y+y, z2=z+z;
  var xx=x*x2, xy=x*y2, xz=x*z2, yy=y*y2, yz=y*z2, zz=z*z2;
  var wx=w*x2, wy=w*y2, wz=w*z2;
  return new Float32Array([
    1-(yy+zz), xy+wz, xz-wy, 0,
    xy-wz, 1-(xx+zz), yz+wx, 0,
    xz+wy, yz-wx, 1-(xx+yy), 0,
    t[0], t[1], t[2], 1
  ]);
}

/* =====================================================================
   1. 확률 / 디자인 정의
   ===================================================================== */
var OUTCOMES = [10, 20, 30, 50, 60];
var WEIGHTS  = [0.40, 0.30, 0.17, 0.09, 0.04];

var METALS = {
  gold:      { label:'골드',      stops:[[0,'#ffe296'],[0.3,'#e2b04c'],[0.52,'#7a5212'],[0.7,'#f4d07c'],[1,'#a06f24']] },
  silver:    { label:'실버',      stops:[[0,'#eef4ff'],[0.3,'#b9c9dc'],[0.52,'#536178'],[0.7,'#dbe7f5'],[1,'#7c8da4']] },
  rosegold:  { label:'로즈골드',  stops:[[0,'#ffd9c8'],[0.3,'#e19a80'],[0.52,'#7f4534'],[0.7,'#f7c1ab'],[1,'#a8644e']] },
  platinum:  { label:'플래티넘',  stops:[[0,'#f4fbff'],[0.3,'#b8cfd8'],[0.52,'#50666f'],[0.7,'#d9e8ee'],[1,'#788c95']] },
  champagne: { label:'샴페인골드', stops:[[0,'#fff0c4'],[0.3,'#e1c281'],[0.52,'#765c2a'],[0.7,'#f6dc9f'],[1,'#a5854a']] },
  gunmetal:  { label:'다크건메탈', stops:[[0,'#c9d2dc'],[0.3,'#7b8796'],[0.52,'#1d242c'],[0.7,'#93a0af'],[1,'#3a444f']] },
  whitegold: { label:'화이트골드', stops:[[0,'#f7f1dc'],[0.3,'#e0d2aa'],[0.52,'#7f7149'],[0.7,'#f5ecd0'],[1,'#b0a074']] },
  goldleaf:  { label:'골드리프',  stops:[[0,'#ffe291'],[0.3,'#e3ae45'],[0.52,'#6e4a10'],[0.7,'#f5cf78'],[1,'#996b22']] }
};

var DESIGNS = [
  { // 1
    name:'디크로익 오로라 프리즘', shape:'20면체 아이코사헤드론', geom:'icosa', seed:1101, metal:'gold',
    glowCss:'rgba(255,170,225,.50)',
    params:{ absorb:[0.12,0.10,0.08], tint:[0.86,0.92,1.0], glow:[0.07,0.07,0.12], ior:1.74, disp:0.105, f0:0.075,
             irid:0.95, iridPhase:0.08, opal:0.45, frost:0.0, exposure:1.0, numGlow:0.12 }
  },
  { // 2
    name:'샴페인 다이아몬드 컷', shape:'8면체 다이아몬드 컷', geom:'octa', sy:1.32, seed:2207, metal:'gold',
    glowCss:'rgba(255,205,120,.48)',
    params:{ absorb:[0.20,0.42,0.95], tint:[1.0,0.86,0.60], glow:[0.13,0.10,0.04], ior:2.05, disp:0.085, f0:0.10,
             irid:0.10, iridPhase:0.36, opal:0.06, frost:0.0, exposure:1.15, numGlow:0.10 }
  },
  { // 3
    name:'딥 사파이어 & 시안', shape:'12면체 도데카헤드론', geom:'dodeca', seed:3301, metal:'silver',
    glowCss:'rgba(70,150,255,.55)',
    params:{ absorb:[3.20,1.25,0.16], tint:[0.16,0.55,1.0], glow:[0.012,0.10,0.30], ior:1.77, disp:0.060, f0:0.07,
             irid:0.25, iridPhase:0.55, opal:0.12, frost:0.0, exposure:1.15, numGlow:0.05 }
  },
  { // 4
    name:'로즈 쿼츠 & 오팔', shape:'6각 프리즘', geom:'hexprism', L:0.78, R:0.55, seed:4409, metal:'rosegold',
    glowCss:'rgba(255,170,200,.48)',
    params:{ absorb:[0.10,0.62,0.38], tint:[1.0,0.80,0.88], glow:[0.14,0.07,0.09], ior:1.55, disp:0.070, f0:0.06,
             irid:0.45, iridPhase:0.18, opal:0.50, frost:0.20, exposure:1.10, numGlow:0.08 }
  },
  { // 5
    name:'에메랄드 & 틸', shape:'쌍각뿔 8면체', geom:'octa', sy:1.0, seed:5501, metal:'platinum',
    glowCss:'rgba(40,220,170,.50)',
    params:{ absorb:[3.40,0.62,1.45], tint:[0.10,0.90,0.62], glow:[0.012,0.16,0.12], ior:1.60, disp:0.055, f0:0.065,
             irid:0.18, iridPhase:0.70, opal:0.10, frost:0.0, exposure:1.15, numGlow:0.04 }
  },
  { // 6
    name:'아메시스트 & 바이올렛', shape:'베벨 정육면체', geom:'chamfer', s:1.0, b:0.24, seed:6607, metal:'champagne',
    glowCss:'rgba(170,110,255,.52)',
    params:{ absorb:[2.10,1.90,0.30], tint:[0.72,0.50,1.0], glow:[0.10,0.045,0.21], ior:1.56, disp:0.055, f0:0.065,
             irid:0.30, iridPhase:0.40, opal:0.14, frost:0.0, exposure:1.15, numGlow:0.06 }
  },
  { // 7
    name:'프로스트 문스톤', shape:'8면체 문스톤 컷', geom:'octa', sy:1.12, seed:7703, metal:'gunmetal',
    glowCss:'rgba(160,205,255,.50)',
    params:{ absorb:[0.70,0.42,0.18], tint:[0.78,0.90,1.0], glow:[0.075,0.10,0.155], ior:1.53, disp:0.030, f0:0.07,
             irid:0.30, iridPhase:0.30, opal:0.40, frost:0.46, exposure:1.05, numGlow:0.03 }
  },
  { // 8
    name:'앰버 시트린', shape:'베벨 정육면체', geom:'chamfer', s:1.0, b:0.24, seed:8809, metal:'whitegold',
    glowCss:'rgba(255,170,70,.52)',
    params:{ absorb:[0.25,1.15,3.60], tint:[1.0,0.64,0.12], glow:[0.16,0.075,0.01], ior:1.60, disp:0.060, f0:0.07,
             irid:0.16, iridPhase:0.62, opal:0.10, frost:0.0, exposure:1.15, numGlow:0.06 }
  },
  { // 9
    name:'스모크드 옵시디언 쿼츠', shape:'12면체 도데카헤드론', geom:'dodeca', seed:9901, metal:'goldleaf',
    glowCss:'rgba(190,170,150,.42)',
    params:{ absorb:[1.95,1.80,1.62], tint:[0.50,0.45,0.44], glow:[0.014,0.013,0.012], ior:1.56, disp:0.045, f0:0.055,
             irid:0.03, iridPhase:0.90, opal:0.03, frost:0.0, exposure:0.88, numGlow:0.12 }
  },
  { // 10
    name:'진주 펄 프리즘', shape:'20면체 아이코사헤드론', geom:'icosa', seed:10103, metal:'gold',
    glowCss:'rgba(255,235,210,.50)',
    params:{ absorb:[0.36,0.30,0.28], tint:[1.0,0.96,0.90], glow:[0.15,0.14,0.165], ior:1.62, disp:0.075, f0:0.075,
             irid:0.75, iridPhase:0.50, opal:0.75, frost:0.10, exposure:1.08, numGlow:0.10 }
  }
];

/* =====================================================================
   2. 다면체 지오메트리
   ===================================================================== */
function newellNormal(pts){
  var nx = 0, ny = 0, nz = 0;
  for (var i = 0; i < pts.length; i++){
    var p = pts[i], q = pts[(i + 1) % pts.length];
    nx += (p[1] - q[1]) * (p[2] + q[2]);
    ny += (p[2] - q[2]) * (p[0] + q[0]);
    nz += (p[0] - q[0]) * (p[1] + q[1]);
  }
  return V.norm([nx, ny, nz]);
}
function icosaDirs(){
  var t = (1 + Math.sqrt(5)) / 2, v = [], a, b;
  for (a = -1; a <= 1; a += 2) for (b = -1; b <= 1; b += 2){
    v.push([0, a, b*t], [a, b*t, 0], [a*t, 0, b]);
  }
  return v.map(V.norm);
}
function rawIcosa(){
  var d = icosaDirs(), i, j, k, edge = Infinity;
  for (i = 0; i < d.length; i++) for (j = i + 1; j < d.length; j++) edge = Math.min(edge, V.len(V.sub(d[i], d[j])));
  var faces = [];
  for (i = 0; i < d.length; i++) for (j = i + 1; j < d.length; j++) for (k = j + 1; k < d.length; k++){
    if (V.len(V.sub(d[i], d[j])) < edge*1.05 && V.len(V.sub(d[j], d[k])) < edge*1.05 && V.len(V.sub(d[i], d[k])) < edge*1.05){
      faces.push({ verts: [d[i], d[j], d[k]], hasNum: true });
    }
  }
  return faces; // 20
}
function rawDodeca(){
  var phi = (1 + Math.sqrt(5)) / 2, ip = 1 / phi, pts = [], x, y, z, a, b, i, j;
  for (x = -1; x <= 1; x += 2) for (y = -1; y <= 1; y += 2) for (z = -1; z <= 1; z += 2) pts.push([x, y, z]);
  for (a = -1; a <= 1; a += 2) for (b = -1; b <= 1; b += 2){
    pts.push([0, a*ip, b*phi], [a*ip, b*phi, 0], [a*phi, 0, b*ip]);
  }
  var n = pts.length, edge = Infinity;
  for (i = 0; i < n; i++) for (j = 0; j < n; j++) if (i !== j) edge = Math.min(edge, V.len(V.sub(pts[i], pts[j])));
  var diag = edge * phi; // 오각형 대각선
  var adj = [];
  for (i = 0; i < n; i++){
    var list = [];
    for (j = 0; j < n; j++) if (j !== i && Math.abs(V.len(V.sub(pts[i], pts[j])) - edge) < 1e-6) list.push(j);
    adj.push(list);
  }
  var planeMap = {}, faces = [];
  for (i = 0; i < n; i++){
    var nb = adj[i];
    for (var u = 0; u < nb.length; u++) for (var w = u + 1; w < nb.length; w++){
      var pa = nb[u], pb = nb[w];
      if (Math.abs(V.len(V.sub(pts[pa], pts[pb])) - diag) > 1e-6) continue;
      var nn = V.norm(V.cross(V.sub(pts[pa], pts[i]), V.sub(pts[pb], pts[i])));
      var d = V.dot(nn, pts[i]);
      if (d < 0){ nn = V.mul(nn, -1); d = -d; }
      var key = nn[0].toFixed(3) + ',' + nn[1].toFixed(3) + ',' + nn[2].toFixed(3) + ',' + d.toFixed(3);
      if (planeMap[key]) continue;
      planeMap[key] = true;
      var vs = [];
      for (j = 0; j < n; j++) if (Math.abs(V.dot(pts[j], nn) - d) < 1e-4) vs.push(pts[j]);
      var c = [0, 0, 0];
      vs.forEach(function(p){ c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; });
      c = V.mul(c, 1 / vs.length);
      var ref = Math.abs(nn[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      var t1 = V.norm(V.cross(ref, nn));
      var t2 = V.cross(nn, t1);
      vs.sort(function(pp, qq){
        var dp = V.sub(pp, c), dq = V.sub(qq, c);
        return Math.atan2(V.dot(dp, t2), V.dot(dp, t1)) - Math.atan2(V.dot(dq, t2), V.dot(dq, t1));
      });
      faces.push({ verts: vs, hasNum: true });
    }
  }
  return faces; // 12 pentagons
}
function rawOcta(sy, sx, sz){
  var faces = [], a, b, c;
  for (a = -1; a <= 1; a += 2) for (b = -1; b <= 1; b += 2) for (c = -1; c <= 1; c += 2){
    faces.push({ verts: [[a*sx, 0, 0], [0, b*sy, 0], [0, 0, c*sz]], hasNum: true });
  }
  return faces; // 8
}
function rawHexPrism(L, R){
  var ring = [], k;
  for (k = 0; k < 6; k++){
    var th = (60 + k * 60) * Math.PI / 180;
    ring.push([R * Math.cos(th), R * Math.sin(th)]); // (y, z)
  }
  var faces = [];
  for (k = 0; k < 6; k++){
    var a = ring[k], b = ring[(k + 1) % 6];
    faces.push({ verts: [[-L, a[0], a[1]], [L, a[0], a[1]], [L, b[0], b[1]], [-L, b[0], b[1]]], hasNum: true });
  }
  faces.push({ verts: ring.map(function(c){ return [L, c[0], c[1]]; }), hasNum: true });
  faces.push({ verts: ring.map(function(c){ return [-L, c[0], c[1]]; }), hasNum: true });
  return faces; // 8
}
function rawChamferCube(s, b){
  var h = s - b, faces = [], axes = [[0,1,2],[1,2,0],[2,0,1]];
  axes.forEach(function(ax){
    var a = ax[0], bb = ax[1], cc = ax[2];
    [1, -1].forEach(function(sg){
      var verts = [[-h,-h],[h,-h],[h,h],[-h,h]].map(function(uv){
        var p = [0,0,0]; p[a] = sg * s; p[bb] = uv[0]; p[cc] = uv[1]; return p;
      });
      faces.push({ verts: verts, hasNum: true });
    });
  });
  axes.forEach(function(ax){
    var a = ax[0], bb = ax[1], cc = ax[2];
    [1, -1].forEach(function(sa){
      [1, -1].forEach(function(sb){
        function mk(sc, which){
          var p = [0,0,0];
          if (which === 0){ p[a] = sa * s; p[bb] = sb * h; } else { p[a] = sa * h; p[bb] = sb * s; }
          p[cc] = sc * h; return p;
        }
        faces.push({ verts: [mk(-1,0), mk(-1,1), mk(1,1), mk(1,0)], hasNum: false });
      });
    });
  });
  [1, -1].forEach(function(sx){ [1, -1].forEach(function(sy){ [1, -1].forEach(function(sz){
    faces.push({ verts: [[sx*s, sy*h, sz*h], [sx*h, sy*s, sz*h], [sx*h, sy*h, sz*s]], hasNum: false });
  }); }); });
  return faces; // 6 + 12 + 8 = 26
}
function rawForDesign(d){
  switch (d.geom){
    case 'icosa': return rawIcosa();
    case 'dodeca': return rawDodeca();
    case 'octa': return rawOcta(d.sy || 1, d.sx || 1, d.sz || 1);
    case 'hexprism': return rawHexPrism(d.L, d.R);
    case 'chamfer': return rawChamferCube(d.s, d.b);
    default: return rawIcosa();
  }
}
function makeLabels(n, seed){
  var rnd = mulberry32((seed * 2654435761) >>> 0), base;
  if (n === 6) base = [10,20,30,50,60,60];
  else if (n === 8) base = [10,10,20,20,30,50,60,60];
  else if (n === 12) base = [10,10,10,10,20,20,20,30,30,50,60,60];
  else if (n === 20) base = [10,10,10,10,10,10,10,10,20,20,20,20,20,30,30,30,50,50,60,60];
  else {
    base = [];
    while (base.length < n) base = base.concat(OUTCOMES);
    base.length = n;
    if (base.indexOf(60) < 0) base[n - 1] = 60;
  }
  for (var i = base.length - 1; i > 0; i--){
    var j = Math.floor(rnd() * (i + 1));
    var tmp = base[i]; base[i] = base[j]; base[j] = tmp;
  }
  return base;
}

/* 아틀라스: 3열 x 2행, 셀 512px — 10,20,40 / 60,100,200 */
var ATLAS = { CELL:512, COLS:3, ROWS:2 };

function makeGeometry(rawFaces, seed, targetAvg){
  var tmp = rawFaces.map(function(rf){
    var pts = rf.verts.map(function(p){ return [p[0], p[1], p[2]]; });
    var c = [0,0,0];
    pts.forEach(function(p){ c[0]+=p[0]; c[1]+=p[1]; c[2]+=p[2]; });
    c = V.mul(c, 1 / pts.length);
    var n = newellNormal(pts);
    if (V.dot(n, c) < 0){ pts.reverse(); n = V.mul(n, -1); }
    return { pts: pts, c: c, n: n, d: V.dot(n, c), hasNum: rf.hasNum };
  });

  var maxR = 0, minD = Infinity;
  tmp.forEach(function(f){
    f.pts.forEach(function(p){ maxR = Math.max(maxR, V.len(p)); });
    minD = Math.min(minD, f.d);
  });
  var scale = targetAvg / ((maxR + minD) / 2);
  tmp.forEach(function(f){
    f.pts = f.pts.map(function(p){ return V.mul(p, scale); });
    f.c = V.mul(f.c, scale);
    f.d *= scale;
  });

  var numFaces = tmp.filter(function(f){ return f.hasNum; });
  var labels = makeLabels(numFaces.length, seed);
  numFaces.forEach(function(f, i){ f.num = labels[i]; });
  tmp.filter(function(f){ return !f.hasNum; }).forEach(function(f){ f.num = null; });

  var pos = [], nor = [], uv = [], numAttr = [], rimAttr = [], planes = [], planeKeys = {};

  tmp.forEach(function(f){
    var n = f.n, c = f.c;
    var up = [0,1,0];
    var t2 = V.sub(up, V.mul(n, V.dot(up, n)));
    if (V.len(t2) < 0.25){ up = [0,0,1]; t2 = V.sub(up, V.mul(n, V.dot(up, n))); }
    if (V.len(t2) < 0.25){ up = [1,0,0]; t2 = V.sub(up, V.mul(n, V.dot(up, n))); }
    t2 = V.norm(t2);
    var t1 = V.cross(t2, n);
    var m = f.pts.length, a = Infinity, i;
    for (i = 0; i < m; i++){
      var p0 = f.pts[i], p1 = f.pts[(i + 1) % m];
      var e = V.norm(V.sub(p1, p0));
      a = Math.min(a, V.len(V.cross(V.sub(c, p0), e)));
    }
    var k = 0.50 / a;
    f.t1 = t1; f.t2 = t2;
    var idx = f.num != null ? OUTCOMES.indexOf(f.num) : -1;
    var col = idx >= 0 ? idx % ATLAS.COLS : 0;
    var rowTop = idx >= 0 ? Math.floor(idx / ATLAS.COLS) : 0;
    var U0 = col / ATLAS.COLS;
    var V0 = (ATLAS.ROWS - 1 - rowTop) / ATLAS.ROWS;

    for (i = 0; i < m; i++){
      var tri = [c, f.pts[i], f.pts[(i + 1) % m]];
      var rims = [1, 0, 0];
      for (var q = 0; q < 3; q++){
        var p = tri[q];
        pos.push(p[0], p[1], p[2]);
        nor.push(n[0], n[1], n[2]);
        rimAttr.push(rims[q]);
        if (idx >= 0){
          var d = V.sub(p, c);
          var u = 0.5 + V.dot(d, t1) * k;
          var v = 0.5 + V.dot(d, t2) * k;
          uv.push(U0 + u / ATLAS.COLS, V0 + v / ATLAS.ROWS);
          numAttr.push(1);
        } else {
          uv.push(0.02, 0.02); numAttr.push(0);
        }
      }
    }
    var key = n[0].toFixed(3) + ',' + n[1].toFixed(3) + ',' + n[2].toFixed(3) + ',' + f.d.toFixed(3);
    if (!planeKeys[key]){ planeKeys[key] = true; planes.push([n[0], n[1], n[2], f.d]); }
  });

  return {
    pos: new Float32Array(pos), nor: new Float32Array(nor),
    uv: new Float32Array(uv), numAttr: new Float32Array(numAttr), rimAttr: new Float32Array(rimAttr),
    planes: planes, faces: tmp
  };
}

/* =====================================================================
   3. 숫자 아틀라스 (캔버스 2D → 텍스처)
   ===================================================================== */
function drawNumeral(ctx, text, cx, cy, cell, metal){
  var FONT = '"Cinzel", "Trajan Pro", Georgia, "Noto Serif CJK KR", "Liberation Serif", "Times New Roman", serif';
  var fs = 205;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 ' + fs + 'px ' + FONT;
  var w = ctx.measureText(text).width;
  var maxW = cell * 0.86;
  if (w > maxW){ fs *= maxW / w; ctx.font = '700 ' + fs + 'px ' + FONT; }
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  // 1) 음각 홈 + 그림자
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.80)';
  ctx.shadowBlur = fs * 0.075;
  ctx.shadowOffsetY = fs * 0.035;
  ctx.lineWidth = fs * 0.11;
  ctx.strokeStyle = 'rgba(6,5,14,0.55)';
  ctx.strokeText(text, cx, cy);
  ctx.restore();

  // 2) 금속 그라디언트
  var g = ctx.createLinearGradient(0, cy - fs * 0.46, 0, cy + fs * 0.46);
  for (var i = 0; i < metal.stops.length; i++) g.addColorStop(metal.stops[i][0], metal.stops[i][1]);
  ctx.fillStyle = g;
  ctx.fillText(text, cx, cy);

  // 3) 상단 베벨 하이라이트 + 하단 그림자
  var hg = ctx.createLinearGradient(0, cy - fs * 0.46, 0, cy + fs * 0.46);
  hg.addColorStop(0.0, 'rgba(255,255,255,0.90)');
  hg.addColorStop(0.42, 'rgba(255,255,255,0.06)');
  hg.addColorStop(0.62, 'rgba(0,0,0,0.16)');
  hg.addColorStop(1.0, 'rgba(255,255,255,0.42)');
  ctx.lineWidth = fs * 0.022;
  ctx.strokeStyle = hg;
  ctx.strokeText(text, cx, cy);

  ctx.restore();
}

/* =====================================================================
   4. GLSL 셰이더
   ===================================================================== */
var DIE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in float aNum;
layout(location = 4) in float aRim;
uniform mat4 uModel;
uniform mat4 uViewProj;
out vec3 vWorld;
out vec3 vNormal;
out vec2 vUv;
out float vNum;
out float vRim;
void main(){
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vNormal = mat3(uModel) * aNormal;
  vUv = aUv;
  vNum = aNum;
  vRim = aRim;
  gl_Position = uViewProj * w;
}`;

var DIE_FS = `#version 300 es
precision highp float;

in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
in float vNum;
in float vRim;
out vec4 outColor;

uniform vec3 uCamPos;
uniform vec4 uPlanes[26];
uniform int uPlaneCount;
uniform sampler2D uNumTex;

uniform vec3 uAbsorb;
uniform vec3 uTint;
uniform vec3 uGlow;
uniform float uIOR;
uniform float uDisp;
uniform float uF0;
uniform float uIrid;
uniform float uIridPhase;
uniform float uOpal;
uniform float uFrost;
uniform float uExposure;
uniform float uNumGlow;
uniform float uSpark;

vec3 palette(float t){
  return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
}
vec3 paletteSoft(float t){
  return mix(vec3(1.0), 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.04, 0.37, 0.70))), 0.72);
}

/* 내부 반사 패싯 스파클: 방향 기반 셀 패턴으로 크리스탈 속 빛나는 조각 생성 */
float innerFacets(vec3 d){
  vec3 p = d * 9.0;
  vec3 ip = floor(p);
  vec3 fp = fract(p) - 0.5;
  float h = fract(sin(dot(ip, vec3(127.1, 311.7, 74.7))) * 43758.5453);
  float fall = 1.0 - smoothstep(0.12, 0.48, max(abs(fp.x), max(abs(fp.y), abs(fp.z))));
  return step(0.52, h) * fall;
}

/* 보석 스튜디오 환경: 그라디언트 돔 + 컬러 월 + 날카로운 소프트박스/스파클 */
vec3 envColor(vec3 d){
  d = normalize(d);
  float y = d.y;
  float az = atan(d.z, d.x + 1.0e-5);

  // 스튜디오 돔: 어두운 바닥 → 푸른 천장
  vec3 sky = mix(vec3(0.016, 0.022, 0.046), vec3(0.085, 0.115, 0.205), smoothstep(-0.25, 0.95, y));
  vec3 col = mix(vec3(0.014, 0.013, 0.026), sky, smoothstep(-0.55, 0.05, y));

  // 부드러운 컴러 월 (넓은 로브)
  col += vec3(0.22, 0.17, 0.38) * smoothstep(-0.3, 1.0, cos(az - 2.3)) * 0.30;
  col += vec3(0.06, 0.20, 0.30) * smoothstep(-0.3, 1.0, cos(az + 1.0)) * 0.30;
  col += vec3(0.30, 0.14, 0.18) * smoothstep(-0.3, 1.0, cos(az - 0.55)) * 0.25;

  // 수평선 헤이즈
  col += vec3(0.18, 0.22, 0.40) * exp(-abs(y + 0.03) * 7.0) * 0.30;

  // 키 소프트박스 (오른쪽 위)
  float k = dot(d, normalize(vec3(0.45, 0.80, 0.40)));
  col += vec3(1.0, 0.97, 0.90) * smoothstep(0.88, 0.955, k) * 2.8;

  // 천장 라이트 바
  float td = dot(d, normalize(vec3(0.0, 1.0, 0.15)));
  col += vec3(0.88, 0.94, 1.0) * smoothstep(0.89, 0.96, td) * 1.5;

  // 왼쪽 쿨 윈도우
  float f = dot(d, normalize(vec3(-0.80, 0.22, 0.55)));
  col += vec3(0.62, 0.80, 1.0) * smoothstep(0.885, 0.96, f) * 1.9;

  // 오른쪽 로즈 림
  float rr = dot(d, normalize(vec3(0.85, 0.05, 0.52)));
  col += vec3(1.0, 0.82, 0.90) * smoothstep(0.89, 0.965, rr) * 1.25;

  // 뒤쪽 웜 림
  float bd = dot(d, normalize(vec3(-0.15, 0.35, -0.92)));
  col += vec3(1.0, 0.82, 0.60) * smoothstep(0.875, 0.96, bd) * 1.8;

  // 세로 창살 스트립
  float st = sin(az * 9.0 + d.y * 2.0);
  col += vec3(0.75, 0.86, 1.0) * smoothstep(0.94, 0.99, st * 0.5 + 0.5) * smoothstep(0.05, 0.45, y) * 1.3;

  // 점광원 스파클
  float sp = sin(d.x * 31.0 + 1.7) * sin(d.y * 27.0 + 0.3) * sin(d.z * 29.0 + 2.1);
  col += vec3(1.0, 0.98, 0.95) * smoothstep(0.87, 0.995, sp) * 2.6;

  // 내부 패싯 스파클 (굴절/반사 시 각진 빛 조각)
  col += vec3(0.85, 0.92, 1.0) * innerFacets(d) * 1.3;

  // 바닥 쪽은 어둡게
  col *= mix(1.0, 0.40, smoothstep(-0.2, -0.9, y));
  return max(col, 0.0);
}

bool traceExit(vec3 P, vec3 D, out float tHit, out vec3 nHit){
  float tBest = 1.0e5;
  vec3 nBest = vec3(0.0);
  for (int i = 0; i < 26; i++){
    if (i >= uPlaneCount) break;
    vec4 pl = uPlanes[i];
    float den = dot(pl.xyz, D);
    if (den > 1.0e-4){
      float t = (pl.w - dot(pl.xyz, P)) / den;
      if (t > 1.0e-3 && t < tBest){ tBest = t; nBest = pl.xyz; }
    }
  }
  tHit = tBest;
  nHit = nBest;
  return tBest < 1.0e4;
}

vec3 aces(vec3 x){
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main(){
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  float ndv = clamp(dot(N, V), 0.0, 1.0);

  /* ---- 1. 굴절 진입 ---- */
  vec3 dir = refract(-V, N, 1.0 / uIOR);
  if (dot(dir, dir) < 1.0e-6) dir = -V;
  vec3 pos = vWorld - N * 0.004;

  float path = 0.0;
  vec3 exitN = N;
  vec3 dirAtExit = dir;
  vec3 escDir = -V;
  bool escaped = false;

  for (int b = 0; b < 2; b++){
    float tHit; vec3 nHit;
    if (!traceExit(pos, dir, tHit, nHit)) break;
    vec3 hitP = pos + dir * tHit;
    path += tHit;
    exitN = nHit;
    dirAtExit = dir;
    vec3 od = refract(dir, -nHit, uIOR);
    if (dot(od, od) > 1.0e-5){ escDir = od; escaped = true; break; }
    /* 내부 전반사 → 한 번 더 */
    dir = reflect(dir, -nHit);
    pos = hitP + dir * 0.001 - nHit * 0.004;
  }
  if (!escaped){
    vec3 od = refract(dirAtExit, -exitN, uIOR);
    escDir = dot(od, od) > 1.0e-5 ? od : reflect(dirAtExit, -exitN);
  }

  /* ---- 2. 분산(무지개빛): 채널별 굴절률 ---- */
  vec3 rDir = refract(dirAtExit, -exitN, uIOR - uDisp);
  vec3 bDir = refract(dirAtExit, -exitN, uIOR + uDisp);
  if (dot(rDir, rDir) < 1.0e-5) rDir = escDir;
  if (dot(bDir, bDir) < 1.0e-5) bDir = escDir;
  vec3 trans = vec3(envColor(rDir).r, envColor(escDir).g, envColor(bDir).b);
  trans = trans / (1.0 + 0.28 * trans);   // 하이라이트 압축(색 유지)

  /* ---- 3. 내부 흡수(깊이에 따른 색) + 은은한 내부 발광 ---- */
  vec3 att = exp(-uAbsorb * path);
  vec3 body = trans * att;
  body += uGlow * (0.45 + 0.55 * ndv);

  if (uFrost > 0.001){
    vec3 milk = (0.30 + 0.70 * ndv) * mix(uTint, vec3(1.0), 0.15) * 0.50 + uGlow * 0.55;
    body = mix(body, body * 0.35 + milk, uFrost);
  }

  /* ---- 4. 박막 간섭(이리데센스) ---- */
  float filmT = ndv * 1.10 + dot(N, vec3(0.30, 0.62, 0.50)) * 1.45 + uIridPhase;
  vec3 film = palette(filmT);
  body *= mix(vec3(1.0), 0.50 + 1.15 * film, uIrid * 0.80);

  /* ---- 5. 프레넬 반사 ---- */
  vec3 R = reflect(-V, N);
  vec3 refl = envColor(R);
  vec3 iridMul = mix(vec3(1.0), 0.55 + 1.35 * film, uIrid);
  refl *= iridMul;

  float F = uF0 + (1.0 - uF0) * pow(1.0 - ndv, 4.0);
  vec3 col = mix(body, refl, F);

  /* 오팔 광택 */
  vec3 opalCol = paletteSoft(filmT * 0.85 + 0.12);
  col += opalCol * uOpal * (0.03 + 0.30 * pow(1.0 - ndv, 2.2));

  /* ---- 6. 스페큘러: 날카로운 글린트 + 은은한 광택 ---- */
  vec3 L1 = normalize(vec3(0.45, 0.80, 0.40));
  vec3 L2 = normalize(vec3(-0.80, 0.22, 0.55));
  vec3 L3 = normalize(vec3(0.85, 0.05, 0.52));
  vec3 L4 = normalize(vec3(0.25, 0.55, 1.00));
  vec3 L5 = normalize(vec3(0.20, 0.95, 0.25));
  float h1 = max(dot(N, normalize(L1 + V)), 0.0);
  float h2 = max(dot(N, normalize(L2 + V)), 0.0);
  float h3 = max(dot(N, normalize(L3 + V)), 0.0);
  float h4 = max(dot(N, normalize(L4 + V)), 0.0);
  float h5 = max(dot(N, normalize(L5 + V)), 0.0);
  float s1 = pow(h1, 340.0);
  float s2 = pow(h2, 220.0);
  float s3 = pow(h3, 180.0);
  float s4 = pow(h4, 260.0);
  float s5 = pow(h5, 140.0);
  float b1 = pow(h1, 34.0);
  float b4 = pow(h4, 30.0);
  vec3 specTint = mix(vec3(1.0), uTint, 0.22);
  col += specTint * vec3(1.0, 0.97, 0.90) * (s1 * (1.4 + uSpark * 2.6) + b1 * 0.02);
  col += specTint * vec3(0.55, 0.78, 1.0) * s2 * 0.75;
  col += specTint * vec3(1.0, 0.65, 0.85) * s3 * 0.55;
  col += specTint * vec3(1.0, 1.0, 1.0) * (s4 * (0.85 + uSpark * 1.6) + b4 * 0.018);
  col += specTint * vec3(0.90, 0.95, 1.0) * s5 * 0.5;

  /* ---- 6.5 면 경계 캐치라이트 (컷 보석의 빛나는 모서리) ---- */
  float rim = clamp(vRim, 0.0, 1.0);
  float edgeF = pow(1.0 - rim, 5.0);
  vec3 edgeCol = mix(vec3(1.0), 0.45 + 0.75 * film, 0.45);
  col += edgeCol * edgeF * (0.14 + 0.70 * F + 0.22 * uIrid) * (0.55 + 0.45 * ndv) * 0.80;

  /* ---- 7. 톤매핑 ---- */
  col = aces(col * uExposure);
  col = pow(col, vec3(1.0 / 2.2));

  /* ---- 8. 음각 금속 숫자 ---- */
  vec4 nt = texture(uNumTex, vUv);
  float m = clamp(nt.a * vNum, 0.0, 1.0);
  if (m > 0.002){
    vec3 metalTex = pow(nt.rgb, vec3(2.2));
    float lit = 0.76 + 0.34 * ndv;
    vec3 metal = metalTex * lit;
    metal += metalTex * uNumGlow;
    metal += vec3(1.0, 0.95, 0.82) * (s1 * 1.5 + s2 * 0.6 + s4 * 0.8 + b1 * 0.10);
    metal = aces(metal * uExposure);
    metal = pow(metal, vec3(1.0 / 2.2));
    col = mix(col, metal, m * 0.98);
  }

  outColor = vec4(col, 1.0);
}`;

var FLOOR_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uViewProj;
uniform float uFloorY;
out vec2 vXZ;
void main(){
  vXZ = aPos.xz;
  gl_Position = uViewProj * vec4(aPos.x, uFloorY, aPos.z, 1.0);
}`;

var FLOOR_FS = `#version 300 es
precision highp float;
in vec2 vXZ;
out vec4 outColor;
uniform vec3 uFloorTint;
uniform float uTime;
uniform float uFloorAmt;
uniform float uCausticIrid;
uniform float uHop;

vec3 palette(float t){
  return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
}

void main(){
  vec2 p = vXZ;
  float r = length(p);

  /* 접촉 그림자 (떠오르면 작아짐) */
  float sc = 1.0 / (1.0 + uHop * 1.8);
  float sh = exp(-r * r * 3.0) * 0.88 * sc;

  /* 무지개 코스틱: 가는 실처럼 번지는 빛줄기 */
  float t = uTime;
  float w1 = sin(p.x * 7.0 + sin(p.y * 5.0 + t * 0.5) * 1.8 + t * 0.6);
  float w2 = sin(p.y * 8.5 + sin(p.x * 6.0 - t * 0.4) * 1.6 - t * 0.5);
  float web = pow(clamp(1.0 - abs(w1 * w2), 0.0, 1.0), 7.0);
  float halo = smoothstep(0.55, 1.0, 0.5 + 0.5 * w1 * w2) * 0.35;
  float fall = exp(-r * r * 2.1);
  float a = atan(p.y + 1.0e-5, p.x + 1.0e-5);
  vec3 hueCol = palette(a * 0.32 + r * 1.4 + t * 0.08);
  vec3 cCol = mix(uFloorTint, hueCol, uCausticIrid);
  vec3 add = cCol * (web + halo) * fall * uFloorAmt * 0.85;
  add += uFloorTint * exp(-r * r * 1.6) * 0.05 * uFloorAmt;

  outColor = vec4(add, sh);
}`;

/* =====================================================================
   5. 상태 / 저장 / 날짜
   ===================================================================== */
var STORE_KEY = 'crystalDice.v1';

function todayStr(d){
  d = d || new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function fnv1a(str){
  var h = 2166136261 >>> 0;
  for (var i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
function dailyIndexFor(ds){
  var h = fnv1a('crystal-dice::' + ds);
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) % DESIGNS.length;
}
function loadState(){
  var b = window.__diceBridge;
  if (b && b.getState) { var s = b.getState(); return { points: s.points||0, lastRollDate: s.lastRollDate||null, lastOutcome: (s.lastOutcome==null?null:s.lastOutcome) }; }
  return { points: 0, lastRollDate: null, lastOutcome: null };
}
function saveState(){
  var b = window.__diceBridge;
  if (b && b.onRoll) b.onRoll(state.lastOutcome);
}
function pickOutcome(){
  var r = Math.random(), acc = 0;
  for (var i = 0; i < OUTCOMES.length; i++){
    acc += WEIGHTS[i];
    if (r < acc) return OUTCOMES[i];
  }
  return OUTCOMES[OUTCOMES.length - 1];
}
function isRolledToday(){
  return state.lastRollDate === todayStr() && state.lastOutcome != null;
}
function fmt(n){ return Number(n).toLocaleString('en-US'); }

/* =====================================================================
   6. DOM 참조 & UI
   ===================================================================== */
function $(id){ return document.getElementById(id); }
var pointsValue = $('pointsValue'), pointsBox = $('pointsBox');
var todayTag = $('todayTag'), todayIndex = $('todayIndex'), todayTagText = $('todayTagText');
var diceName = $('diceName'), diceMeta = $('diceMeta');
var dieWrap = $('dieWrap'), dieGlow = $('dieGlow'), fx = $('fx'), ring = $('ring');
var toast = $('toast'), toastMain = $('toastMain'), toastSub = $('toastSub'), tapHint = $('tapHint');
var statusChip = $('statusChip'), statusChipText = $('statusChipText'), statusSub = $('statusSub');
var oddsList = $('oddsList'), devDice = $('devDice'), todayBtn = $('todayBtn'), resetBtn = $('resetBtn');
var canvas = $('gl');

var state = loadState();
var dailyDateStr = todayStr();
var dailyIndex = dailyIndexFor(dailyDateStr);
var previewIndex = null;
var activeDesign = dailyIndex;
var animState = 'idle'; // 'idle' | 'rolling' | 'settled'
var q = [0, 0, 0, 1];
var baseSettledQ = null;
var hop = 0;
var sparkBoost = 0;
var roll = null;
var lastSparkAt = 0;
var devDiceBtns = [];
var toastTimer = 0;
var poseOverride = null; // 테스트/시트용 고정 포즈 {yaw, tilt}

var SPARK_COLORS = ['#ffe9a8', '#ffffff', '#bfe9ff', '#ffc4e8', '#c9b3ff', '#a8ffd8', '#ffd27a'];

/* ---- 당첨 확률 칩 ---- */
OUTCOMES.forEach(function(v, i){
  var el = document.createElement('span');
  el.className = 'odd';
  el.dataset.v = String(v);
  el.innerHTML = '<b>' + v + '</b><i>' + (+(WEIGHTS[i] * 100).toFixed(2)) + '%</i>';
  oddsList.appendChild(el);
});

/* ---- DEV: 1~10 미리보기 버튼 ---- */
DESIGNS.forEach(function(d, i){
  var b = document.createElement('button');
  b.type = 'button';
  b.className = 'devdie';
  b.textContent = String(i + 1);
  b.title = (i + 1) + '. ' + d.name;
  b.setAttribute('aria-label', (i + 1) + '번 ' + d.name + ' 미리보기');
  b.addEventListener('click', function(){
    if (animState === 'rolling') return;
    previewIndex = i;
    applyDesign(i);
  });
  devDice.appendChild(b);
  devDiceBtns.push(b);
});

todayBtn.addEventListener('click', function(){
  if (animState === 'rolling') return;
  previewIndex = null;
  applyDesign(dailyIndex);
});

resetBtn.addEventListener('click', function(){
  if (animState === 'rolling') return;
  state.lastRollDate = null;
  state.lastOutcome = null;
  saveState();
  baseSettledQ = null;
  animState = 'idle';
  syncUI();
  showToast('오늘 기록을 초기화했습니다', '다시 굴려볼 수 있어요');
});

/* ---- 토스트 ---- */
function showToast(main, sub){
  toastMain.textContent = main;
  toastSub.textContent = sub || '';
  toast.classList.remove('show');
  void toast.offsetWidth;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function(){ toast.classList.remove('show'); }, 2400);
}
function hideToast(){
  clearTimeout(toastTimer);
  toast.classList.remove('show');
}
function pulseChip(){
  statusChip.classList.remove('pulse');
  void statusChip.offsetWidth;
  statusChip.classList.add('pulse');
}

/* ---- 포인트 카운트업 ---- */
function animatePoints(from, to){
  var t0 = performance.now(), dur = 720;
  function step(now){
    var u = Math.min(1, (now - t0) / dur);
    var e = 1 - Math.pow(1 - u, 3);
    pointsValue.textContent = fmt(Math.round(from + (to - from) * e));
    if (u < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
  pointsBox.classList.remove('bump');
  void pointsBox.offsetWidth;
  pointsBox.classList.add('bump');
}

/* ---- +N P 플로팅 & 반짝이 ---- */
function showGain(n){
  var el = document.createElement('div');
  el.className = 'gain' + (n >= 100 ? ' big' : n >= 60 ? ' mid' : '');
  el.innerHTML = '+' + n + '<small>P</small>';
  fx.appendChild(el);
  setTimeout(function(){ el.remove(); }, 1800);
  ring.classList.remove('burst');
  void ring.offsetWidth;
  ring.classList.add('burst');
}
function spawnSpark(xPct, yPct, opts){
  opts = opts || {};
  var s = document.createElement('i');
  s.className = 'spark';
  s.textContent = ['✦','✧','✶','◆','✷'][Math.floor(Math.random() * 5)];
  var c = opts.color || SPARK_COLORS[Math.floor(Math.random() * SPARK_COLORS.length)];
  s.style.left = xPct + '%';
  s.style.top = yPct + '%';
  s.style.setProperty('--dx', (opts.dx == null ? 0 : opts.dx) + 'px');
  s.style.setProperty('--dy', (opts.dy == null ? 0 : opts.dy) + 'px');
  s.style.setProperty('--rot', (opts.rot == null ? (Math.random() * 360 - 180) : opts.rot) + 'deg');
  s.style.setProperty('--d', (opts.dur == null ? 1.0 : opts.dur) + 's');
  s.style.fontSize = (opts.size == null ? (8 + Math.random() * 10) : opts.size) + 'px';
  s.style.color = c;
  s.style.textShadow = '0 0 10px ' + c;
  fx.appendChild(s);
  s.addEventListener('animationend', function(){ s.remove(); });
  setTimeout(function(){ s.remove(); }, 2600);
}
function burstSparkles(outcome){
  var count = outcome >= 50 ? 42 : outcome >= 60 ? 32 : outcome >= 40 ? 26 : 20;
  for (var i = 0; i < count; i++){
    var ang = Math.random() * Math.PI * 2;
    var dist = 60 + Math.random() * (outcome >= 50 ? 155 : 110);
    spawnSpark(50 + (Math.random() * 4 - 2), 46 + (Math.random() * 8 - 4), {
      dx: Math.cos(ang) * dist,
      dy: Math.sin(ang) * dist * 0.85 - 22,
      size: 9 + Math.random() * 12,
      dur: 0.9 + Math.random() * 0.6
    });
  }
}
function rollSparkle(){
  var ang = Math.random() * Math.PI * 2, r = 24 + Math.random() * 16;
  spawnSpark(50 + Math.cos(ang) * r, 48 + Math.sin(ang) * r * 0.8, {
    dx: (Math.random() - 0.5) * 70,
    dy: -28 - Math.random() * 52,
    size: 7 + Math.random() * 8,
    dur: 0.7 + Math.random() * 0.4
  });
}

/* ---- UI 동기화 ---- */
function syncUI(){
  var _b = window.__diceBridge;
  if (_b && _b.getState && animState !== 'rolling') { var _s = _b.getState(); state.points = _s.points||0; state.lastRollDate = _s.lastRollDate||null; state.lastOutcome = (_s.lastOutcome==null?null:_s.lastOutcome); }
  var rolled = isRolledToday();
  var d = DESIGNS[activeDesign];
  pointsValue.textContent = (window.__diceBridge && window.__diceBridge.pointsLabel) ? window.__diceBridge.pointsLabel() : fmt(state.points);

  todayIndex.textContent = '#' + String(activeDesign + 1).padStart(2, '0');
  todayTagText.textContent = previewIndex == null ? '오늘의 주사위' : '미리보기';
  todayTag.classList.toggle('preview', previewIndex != null);

  if (animState === 'rolling'){
    statusChip.dataset.state = 'rolling';
    statusChipText.textContent = '굴리는 중…';
    statusSub.textContent = '탱굴탱굴 뱅글뱅글…';
  } else if (rolled){
    statusChip.dataset.state = 'done';
    statusChipText.textContent = '오늘 완료 · 내일 다시';
    statusSub.innerHTML = '오늘의 결과 <b>+' + state.lastOutcome + ' P</b> 적립! 내일 새로운 주사위가 열려요';
  } else {
    statusChip.dataset.state = 'ready';
    statusChipText.textContent = '오늘 1회 굴리기 가능';
    statusSub.textContent = '주사위를 탭하면 오늘의 운이 결정됩니다';
  }

  var odds = oddsList.querySelectorAll('.odd');
  for (var i = 0; i < odds.length; i++){
    var isWin = rolled && animState !== 'rolling' && Number(odds[i].dataset.v) === state.lastOutcome;
    odds[i].classList.toggle('win', !!isWin);
  }
  tapHint.classList.toggle('hidden', rolled || animState === 'rolling');
  dieWrap.classList.toggle('is-rolling', animState === 'rolling');
  dieWrap.classList.toggle('is-done', rolled);
}

/* =====================================================================
   7. WebGL2 렌더러
   ===================================================================== */
var gl = null, dieProg = null, floorProg = null, floorVao = null;
var atlasCache = {};
var meshCache = {};
var glOK = false;

var CAM_EYE = [0, 1.20, 5.75];
var CAM_TARGET = [0, -0.07, 0];
var CAM_FOV = 30 * Math.PI / 180;
var TARGET_DIR = V.norm(CAM_EYE); // 주사위 중심 → 카메라 (정면 상단 면의 법선 목표)
var FLOOR_Y = -1.10;
var DIE_SCALE = 0.80;
var GLOBAL_EXPOSURE = 0.66;
var IDLE_TILT = 0.42;

function compileShader(type, src){
  var s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)){
    throw new Error('Shader compile error: ' + gl.getShaderInfoLog(s));
  }
  return s;
}
function createProgram(vsSrc, fsSrc){
  var vs = compileShader(gl.VERTEX_SHADER, vsSrc);
  var fs = compileShader(gl.FRAGMENT_SHADER, fsSrc);
  var p = gl.createProgram();
  gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Program link error: ' + gl.getProgramInfoLog(p));
  var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (var i = 0; i < n; i++){
    var info = gl.getActiveUniform(p, i);
    var name = info.name.replace(/\[0\]$/, '');
    u[name] = gl.getUniformLocation(p, info.name);
  }
  return { p: p, u: u };
}

function initGL(){
  gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  if (!gl) return false;
  dieProg = createProgram(DIE_VS, DIE_FS);
  floorProg = createProgram(FLOOR_VS, FLOOR_FS);

  floorVao = gl.createVertexArray();
  gl.bindVertexArray(floorVao);
  var fb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, fb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-9, 0, -9, 9, 0, -9, -9, 0, 9, 9, 0, 9]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  return true;
}

function uploadMesh(geo){
  var vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  function attr(loc, data, size){
    var b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  }
  attr(0, geo.pos, 3);
  attr(1, geo.nor, 3);
  attr(2, geo.uv, 2);
  attr(3, geo.numAttr, 1);
  attr(4, geo.rimAttr, 1);
  gl.bindVertexArray(null);

  var planes = new Float32Array(26 * 4);
  var pc = Math.min(26, geo.planes.length);
  for (var i = 0; i < pc; i++) planes.set(geo.planes[i], i * 4);
  return { vao: vao, count: geo.pos.length / 3, planes: planes, planeCount: pc, faces: geo.faces };
}

function getMesh(designIdx){
  if (meshCache[designIdx]) return meshCache[designIdx];
  var d = DESIGNS[designIdx];
  var geo = makeGeometry(rawForDesign(d), d.seed, DIE_SCALE);
  var mesh = uploadMesh(geo);
  meshCache[designIdx] = mesh;
  return mesh;
}

function getAtlas(metalKey){
  if (atlasCache[metalKey]) return atlasCache[metalKey];
  var CELL = ATLAS.CELL, COLS = ATLAS.COLS, ROWS = ATLAS.ROWS;
  var cv = document.createElement('canvas');
  cv.width = COLS * CELL; cv.height = ROWS * CELL;
  var ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, cv.width, cv.height);
  var metal = METALS[metalKey];
  OUTCOMES.forEach(function(val, idx){
    var col = idx % COLS, rowTop = Math.floor(idx / COLS);
    drawNumeral(ctx, String(val), col * CELL + CELL / 2, rowTop * CELL + CELL / 2, CELL, metal);
  });
  var tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  var aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  atlasCache[metalKey] = tex;
  return tex;
}

/* 대상 면의 법선을 정면 상단(카메라 방향)으로, 숫자의 위쪽을 화면 위로 정렬하는 쿼터니언 */
function quatForFaceTop(face){
  var d = TARGET_DIR, upW = [0, 1, 0];
  var u = V.norm(V.sub(upW, V.mul(d, V.dot(upW, d))));
  var r = V.cross(u, d);
  var F = [face.t1, face.t2, face.n];
  var Fp = [r, u, d];
  var R = [[0,0,0],[0,0,0],[0,0,0]];
  for (var j = 0; j < 3; j++){
    for (var k = 0; k < 3; k++){
      var s = 0;
      for (var i = 0; i < 3; i++) s += Fp[i][j] * F[i][k];
      R[j][k] = s;
    }
  }
  return qFromMat3(R);
}

function resizeCanvas(){
  var r = dieWrap.getBoundingClientRect();
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  var w = Math.max(1, Math.round(r.width * dpr));
  var h = Math.max(1, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h){
    canvas.width = w;
    canvas.height = h;
  }
}

function render(nowSec){
  var cw = canvas.width, ch = canvas.height;
  if (!cw || !ch || !gl) return;
  gl.viewport(0, 0, cw, ch);
  gl.clearColor(0, 0, 0, 0);
  gl.clearDepth(1.0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);
  gl.frontFace(gl.CCW);

  var proj = m4Perspective(CAM_FOV, cw / ch, 0.1, 60);
  var view = m4LookAt(CAM_EYE, CAM_TARGET, [0, 1, 0]);
  var viewProj = m4Mul(proj, view);

  var design = DESIGNS[activeDesign];
  var P = design.params;
  var mesh = getMesh(activeDesign);

  /* ---- 바닥 (그림자 + 무지개 코스틱) ---- */
  gl.useProgram(floorProg.p);
  gl.uniformMatrix4fv(floorProg.u.uViewProj, false, viewProj);
  gl.uniform1f(floorProg.u.uFloorY, FLOOR_Y);
  gl.uniform3fv(floorProg.u.uFloorTint, P.tint);
  gl.uniform1f(floorProg.u.uTime, nowSec);
  gl.uniform1f(floorProg.u.uFloorAmt, 0.85 + sparkBoost * 0.55);
  gl.uniform1f(floorProg.u.uCausticIrid, clamp(P.irid * 0.9 + 0.25, 0.2, 1));
  gl.uniform1f(floorProg.u.uHop, hop);
  gl.depthMask(false);
  gl.bindVertexArray(floorVao);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.depthMask(true);

  /* ---- 주사위 ---- */
  gl.useProgram(dieProg.p);
  var u = dieProg.u;
  gl.uniformMatrix4fv(u.uViewProj, false, viewProj);
  gl.uniformMatrix4fv(u.uModel, false, m4FromQuat(q, [0, hop, 0]));
  gl.uniform3fv(u.uCamPos, CAM_EYE);
  gl.uniform4fv(u.uPlanes, mesh.planes);
  gl.uniform1i(u.uPlaneCount, mesh.planeCount);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, getAtlas(design.metal));
  gl.uniform1i(u.uNumTex, 0);
  gl.uniform3fv(u.uAbsorb, P.absorb);
  gl.uniform3fv(u.uTint, P.tint);
  gl.uniform3fv(u.uGlow, P.glow);
  gl.uniform1f(u.uIOR, P.ior);
  gl.uniform1f(u.uDisp, P.disp);
  gl.uniform1f(u.uF0, P.f0);
  gl.uniform1f(u.uIrid, P.irid);
  gl.uniform1f(u.uIridPhase, P.iridPhase);
  gl.uniform1f(u.uOpal, P.opal);
  gl.uniform1f(u.uFrost, P.frost);
  gl.uniform1f(u.uExposure, P.exposure * GLOBAL_EXPOSURE);
  gl.uniform1f(u.uNumGlow, P.numGlow);
  gl.uniform1f(u.uSpark, sparkBoost);
  gl.bindVertexArray(mesh.vao);
  gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  gl.bindVertexArray(null);
}

/* =====================================================================
   8. 애니메이션 / 굴리기 로직
   ===================================================================== */
function applyDesign(idx){
  activeDesign = idx;
  var d = DESIGNS[idx];
  diceName.textContent = d.name;
  diceMeta.textContent = d.shape + ' · ' + METALS[d.metal].label + ' 각인';
  dieGlow.style.background = 'radial-gradient(circle, ' + d.glowCss + ' 0%, transparent 68%)';
  devDiceBtns.forEach(function(b, i){ b.classList.toggle('active', i === idx); });
  todayBtn.classList.toggle('active', previewIndex == null);

  var mesh = getMesh(idx);
  roll = null;
  if (isRolledToday()){
    var cands = mesh.faces.filter(function(f){ return f.num === state.lastOutcome; });
    var f = cands[0] || mesh.faces[0];
    baseSettledQ = quatForFaceTop(f);
    q = baseSettledQ.slice();
    animState = 'settled';
  } else {
    baseSettledQ = null;
    animState = 'idle';
  }
  syncUI();
}

function startRoll(){
  if (animState === 'rolling') return;
  if (isRolledToday()){
    showToast('오늘은 이미 굴렸습니다', '내일 다시 도전해 주세요');
    pulseChip();
    return;
  }
  var mesh = getMesh(activeDesign);
  var outcome = pickOutcome();
  var cands = mesh.faces.filter(function(f){ return f.num === outcome; });
  var face = cands[Math.floor(Math.random() * cands.length)];
  var qTarget = quatForFaceTop(face);

  var ang = Math.random() * Math.PI * 2;
  var axis = V.norm([Math.cos(ang), (Math.random() - 0.5) * 1.2, Math.sin(ang)]);

  roll = {
    outcome: outcome,
    face: face,
    qTarget: qTarget,
    qSpin: q.slice(),
    axis: axis,
    speed: 8.5 + Math.random() * 4.5,
    t0: performance.now(),
    dur: 3.05 + Math.random() * 0.45,
    hopFreq: 1.45 + Math.random() * 0.55,
    hopAmp: 0.15
  };
  animState = 'rolling';
  lastSparkAt = 0;
  hideToast();
  syncUI();
}

function finishRoll(){
  var outcome = roll.outcome;
  var qt = roll.qTarget;
  roll = null;
  animState = 'settled';
  baseSettledQ = qt.slice();
  q = qt.slice();
  hop = 0;
  sparkBoost = 1.0;

  var prev = state.points;
  state.points = prev + outcome;
  state.lastRollDate = todayStr();
  state.lastOutcome = outcome;
  saveState();

  showGain(outcome);
  burstSparkles(outcome);
  animatePoints(prev, state.points);
  syncUI();

  try { if (navigator.vibrate) navigator.vibrate(outcome >= 50 ? [30, 40, 70] : 25); } catch (e) {}
}

function updateAnimation(nowSec, dt){
  if (animState === 'idle'){
    if (poseOverride){
      q = qMul(qAxisAngle([1, 0, 0], poseOverride.tilt), qAxisAngle([0, 1, 0], poseOverride.yaw));
    } else {
      q = qMul(
        qAxisAngle([1, 0, 0], IDLE_TILT + 0.10 * Math.sin(nowSec * 0.85)),
        qAxisAngle([0, 1, 0], nowSec * 0.55 + 0.6)
      );
    }
    hop = 0.02 * (0.5 - 0.5 * Math.cos(nowSec * 1.6));
    sparkBoost = Math.max(0, sparkBoost - dt * 2.5);
  } else if (animState === 'settled'){
    if (baseSettledQ){
      q = qMul(baseSettledQ, qAxisAngle([0, 1, 0], 0.035 * Math.sin(nowSec * 1.15)));
    }
    hop = 0.018 * (0.5 - 0.5 * Math.cos(nowSec * 1.5));
    sparkBoost = Math.max(0, sparkBoost - dt * 2.0);
  } else if (animState === 'rolling' && roll){
    var t = (performance.now() - roll.t0) / 1000;
    var dur = roll.dur;
    if (t >= dur){
      finishRoll();
    } else {
      var spinEnd = dur * 0.66;
      if (t < spinEnd){
        var u = t / spinEnd;
        var w = roll.speed * Math.pow(1 - u, 1.45);
        roll.qSpin = qMul(qAxisAngle(roll.axis, w * dt), roll.qSpin);
      }
      var blendStart = spinEnd * 0.62;
      var s = clamp((t - blendStart) / (dur - blendStart), 0, 1);
      var e = easeInOutCubic(s);
      q = qSlerp(roll.qSpin, roll.qTarget, e);
      hop = roll.hopAmp * Math.pow(Math.abs(Math.sin(t * Math.PI * roll.hopFreq)), 1.25) * Math.pow(1 - t / dur, 1.4);
      sparkBoost = 0.65 + 0.35 * Math.sin(t * 14);
      if (nowSec - lastSparkAt > 0.085){
        lastSparkAt = nowSec;
        rollSparkle();
      }
    }
  }
}

var lastFrame = performance.now();
function frame(now){
  requestAnimationFrame(frame);
  var _ov = document.getElementById('diceOverlay');
  if (!_ov || !_ov.classList.contains('open')) { lastFrame = now; return; }
  var dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
  lastFrame = now;
  var nowSec = now / 1000;

  // 자정이 지나면 새 날짜의 주사위로 갱신
  var ts = todayStr();
  if (ts !== dailyDateStr){
    dailyDateStr = ts;
    dailyIndex = dailyIndexFor(ts);
    if (previewIndex == null && animState !== 'rolling') applyDesign(dailyIndex);
    else syncUI();
  }

  updateAnimation(nowSec, dt);
  render(nowSec);
}

/* ---- 탭 / 클릭 / 키보드 ---- */
dieWrap.addEventListener('click', function(){ startRoll(); });
dieWrap.addEventListener('keydown', function(e){
  if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); startRoll(); }
});

/* =====================================================================
   9. 부트
   ===================================================================== */
var _booted = false;
window.__crystalDiceInit = function(){
  if (_booted) { resizeCanvas(); syncUI(); return; }
  _booted = true;
  glOK = initGL();
  resizeCanvas();
  if (window.ResizeObserver){ new ResizeObserver(function(){ resizeCanvas(); }).observe(dieWrap); }
  window.addEventListener('resize', resizeCanvas);
  if (glOK){ applyDesign(dailyIndex); requestAnimationFrame(frame); }
  else { diceName.textContent = 'WebGL2를 지원하지 않는 브라우저입니다'; diceMeta.textContent = '다른 브라우저에서 열어 주세요'; syncUI(); }
};

/* ---- 테스트/검증용 API ---- */
window.__crystalDice = {
  getState: function(){
    return {
      points: state.points, lastRollDate: state.lastRollDate, lastOutcome: state.lastOutcome,
      today: todayStr(), dailyIndex: dailyIndex, previewIndex: previewIndex, activeDesign: activeDesign,
      animState: animState, glOK: glOK, weights: WEIGHTS.slice(), outcomes: OUTCOMES.slice()
    };
  },
  pickOutcome: pickOutcome,
  dailyIndexFor: dailyIndexFor,
  setPreview: function(i){ if (animState === 'rolling') return false; previewIndex = i; applyDesign(i); return true; },
  backToToday: function(){ if (animState === 'rolling') return false; previewIndex = null; applyDesign(dailyIndex); return true; },
  resetToday: function(){ resetBtn.click(); },
  roll: function(){ startRoll(); },
  finishNow: function(){ if (animState === 'rolling' && roll){ roll.t0 = performance.now() - roll.dur * 1000 - 5; } },
  topFace: function(){
    var mesh = getMesh(activeDesign);
    var best = null, bestDot = -2;
    for (var i = 0; i < mesh.faces.length; i++){
      var f = mesh.faces[i];
      var rn = qRotate(q, f.n);
      var dd = V.dot(rn, TARGET_DIR);
      if (dd > bestDot){ bestDot = dd; best = f; }
    }
    return { num: best.num, dot: bestDot, tiltDeg: Math.acos(clamp(bestDot, -1, 1)) * 180 / Math.PI };
  },
  faceLabels: function(){ return getMesh(activeDesign).faces.map(function(f){ return f.num; }); },
  pose: function(yaw, tilt){ poseOverride = { yaw: yaw, tilt: tilt }; },
  clearPose: function(){ poseOverride = null; },
  version: '1.0', syncUI: syncUI, outcomesList: function(){ return OUTCOMES.slice(); }
};

})();
