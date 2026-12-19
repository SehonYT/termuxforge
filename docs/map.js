;(() => {
  const db=window.forgeMap
  const paths=Object.keys(db)
  const $=id=>document.getElementById(id)
  const source='https://github.com/SehonYT/termuxforge/blob/main/'
  const incoming=Object.fromEntries(paths.map(p=>[p,[]]))
  for (const p of paths) for (const dest of Object.keys(db[p].links)) incoming[dest].push(p)
  const edges=paths.reduce((n,p)=>n+incoming[p].length,0)
  $('map-count').textContent=paths.length+' files  /  '+edges+' connections'
  const groups=['All','Core','Codex','Freebuff','OpenCode','Antigravity','Runtime','Tests','Website','Other']
  function group(p) {
    if (p.includes('tests/')) return 'Tests'
    if (/^(core\/|tforge|install.sh|forge.mjs|registry.json)/.test(p)) return 'Core'
    if (/^(shared|runtime)\//.test(p)) return 'Runtime'
    if (p.startsWith('docs/')) return 'Website'
    return groups.find(g=>p.startsWith('packages/'+g.toLowerCase()+'/')) || 'Other'
  }
  function el(tag,parent,label,cls) {
    const e=document.createElement(tag)
    if (label) e.textContent=label
    if (cls) e.className=cls
    parent.append(e)
    return e
  }
  function link(parent,p,label,line) {
    const a=el('a',parent,label)
    a.href=source+p+(line?'#L'+line:'')
    a.target='_blank'
    a.rel='noopener'
  }
  let filter='All'
  const search=$('find')
  for (const g of groups) el('button',$('filters'),g).onclick=()=>{ filter=g; list() }
  function list() {
    const q=search.value.toLowerCase().trim()
    for (const b of $('filters').children) b.setAttribute('aria-pressed',b.textContent===filter)
    const matches=$('matches')
    matches.replaceChildren()
    for (const p of paths) {
      if (filter!=='All' && group(p)!==filter) continue
      const symbol=db[p].symbols.find(([s])=>s.toLowerCase().includes(q))
      if (!p.toLowerCase().includes(q) && !symbol) continue
      const b=el('button',matches)
      el('span',b,p+(q && symbol?' · '+symbol[0]+'()':''))
      el('small',b,db[p].lines+' lines')
      b.onclick=()=>select(p)
    }
    if (!matches.children.length) el('p',matches,'No matches. Try another name or select All.')
    matches.scrollTop=0
  }
  function browse(open) {
    $('wheel').hidden=true
    $('network').setAttribute('aria-pressed','false')
    $('catalog').hidden=!open
    $('diagram').hidden=open
    $('browse').setAttribute('aria-pressed',open)
    $('overview').setAttribute('aria-pressed',!open && !selected)
    if (open) list()
  }
  const columns=$('columns'), board=$('board'), info=$('info')
  let selected
  function select(p,save=true) {
    selected=p
    if (save) history.pushState(null,'',p?'#map/'+p:'#map')
    search.value=''
    filter='All'
    browse(false)
    info.replaceChildren()
    columns.replaceChildren()
    columns.classList.toggle('flow',!p)
    const label=$('map-label')
    label.replaceChildren()
    el('strong',label,p || '01 → 04   /   Installation')
    el('span',label,p?incoming[p].length+' incoming · '+Object.keys(db[p].links).length+' outgoing':'Select a step to explore its source')
    if (p) detail(p)
    else flow()
    board.scrollTop=0
    draw()
    if (save && $('map').getBoundingClientRect().top < -100) $('map').scrollIntoView()
    if (p) {
      const center=columns.querySelector('.hot')
      board.scrollTop=center.offsetTop-(board.clientHeight-center.offsetHeight)/2
      if (save) center.focus({preventScroll:true})
    }
  }
  function column() { return el('div',columns,null,'map-column') }
  function card(col,p,title,sub,cls='') {
    const b=el('button',col,null,'file-card '+cls)
    b.title=p
    el('b',b,title)
    el('small',b,sub)
    b.onclick=()=>p===selected?window.open(source+p,'_blank','noopener'):select(p)
    return b
  }
  function flow() {
    const start=column(), build=column(), tools=column(), finish=column()
    card(start,'install.sh','Install patcher','01 / install.sh')
    card(build,'core/installer/index.mjs','Verify archive','02 / installer','hot')
    const colors=['#274cf2','#0ca67b','#ff8e38','#9365f8']
    for (const [i,g] of groups.slice(2,6).entries())
      card(tools,'packages/'+g.toLowerCase()+'/index.mjs',g,'03 / patch','recipe').style.setProperty('--dot',colors[i])
    card(finish,'core/diagnostics/index.mjs','Test build','04 / verify','final')
    const row=el('div',info,null,'source-row')
    el('span',row,'Explore related paths')
    for (const [name,p] of [['Launcher','tforge'],['Updates','core/updater/index.mjs'],['Activation','core/recovery/backup.mjs'],['Recovery','core/recovery/index.mjs'],['Logs','core/diagnostics/trace.mjs']])
      el('button',row,name+' →').onclick=()=>select(p)
  }
  function detail(p) {
    const file=db[p], left=column(), mid=column(), right=column()
    const row=el('div',info,null,'source-row')
    el('span',row,group(p)+' / '+file.lines+' lines · '+file.symbols.length+' definitions')
    link(row,p,'View source ↗')
    const refs=el('details',info)
    const count=incoming[p].length+Object.keys(file.links).length
    refs.hidden=!count
    el('summary',refs,'Source references ('+count+')')
    const evidence=el('div',refs,null,'map-foot')
    function neighbor(parent,other,from,to) {
      const [kind,line]=db[from].links[to]
      card(parent,other,other.split('/').pop(),(other.slice(0,other.lastIndexOf('/')+1)||'root')+' · '+kind)
      link(evidence,from,from+':'+line+' → '+to,line)
    }
    for (const from of incoming[p]) neighbor(left,from,from,p)
    card(mid,p,p.split('/').pop(),'Selected · source ↗','hot')
    for (const to of Object.keys(file.links)) neighbor(right,to,p,to)
    if (!left.childElementCount) el('span',left,'No indexed callers','map-empty')
    if (!right.childElementCount) el('span',right,'No indexed dependencies','map-empty')
    if (file.symbols.length) {
      const symbols=el('div',info,null,'symbols')
      for (const [name,line] of file.symbols) link(symbols,p,name+'() · '+line,line)
    }
  }
  function draw() {
    if ($('diagram').hidden) return
    const svg=$('wires')
    const vertical=window.matchMedia('(max-width:760px)').matches
    svg.setAttribute('width',columns.offsetWidth)

    svg.innerHTML='<defs><marker id="tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#5476ce"/></marker></defs>'
    const origin=columns.getBoundingClientRect()
    function point(node,out) {
      const r=node.getBoundingClientRect()
      return [r.left-origin.left+r.width*(vertical ? .5 : out),r.top-origin.top+r.height*(vertical?out:.5)]
    }
    // On narrow screens a group can wrap onto several rows. Route to
    // the group boundary so arrows never pass through unrelated files.
    function ports(col) {
      const nodes=col.querySelectorAll('button')
      const grouped=vertical && nodes.length>2
      col.classList.toggle('bundle',grouped)
      return grouped?[col]:nodes
    }
    for (const col of columns.children) ports(col)
    svg.setAttribute('height',columns.offsetHeight)
    for (const col of columns.children) {
      if (!col.nextElementSibling) break
      for (const a of ports(col)) for (const b of ports(col.nextElementSibling)) {
        const [x,y]=point(a,1),[u,v]=point(b,0), h=(x+u)/2,k=(y+v)/2
        const path=document.createElementNS(svg.namespaceURI,'path')
        path.setAttribute('d','M'+x+','+y+' C'+(vertical?[x,k,u,k]:[h,y,h,v])+','+u+','+v)
        path.setAttribute('stroke','#5476ce')
        path.setAttribute('stroke-width','1.6')
        path.setAttribute('fill','none')
        path.setAttribute('marker-end','url(#tip)')
        svg.append(path)
      }
    }
  }
  const colors=['#274cf2','#1765ac','#07836a','#c4571d','#824ade','#c13468','#637394','#956300','#39435e']
  function network(save=true) {
    if (save) history.pushState(null,'','#map/network')
    selected=null
    browse(false)
    $('overview').setAttribute('aria-pressed','false')
    $('network').setAttribute('aria-pressed','true')
    $('diagram').hidden=true
    $('wheel').hidden=false
    search.value=''
    if ($('wheel').childElementCount) return
    const ns='http://www.w3.org/2000/svg'
    function shape(parent,tag,attrs) {
      const node=document.createElementNS(ns,tag)
      for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value)
      parent.append(node)
      return node
    }
    const canvas=shape($('wheel'),'svg',{viewBox:'-270 -270 540 540','aria-label':'Files grouped by package, joined by source references'})
    const side=el('div',$('wheel'),null,'wheel-key')
    el('strong',side,'Repository network')
    el('p',side,'Each dot is a file. Highlight a group or choose a dot to inspect its connections.')
    const key=el('div',side,null,'key-list')
    const status=el('div',side,null,'wheel-status')
    const open=el('button',side,'Explore file →')
    const nodes=new Map(), links=[]
    const arcs=shape(canvas,'g',{}), lines=shape(canvas,'g',{}), dots=shape(canvas,'g',{})
    function highlight(p,g) {
      for (const [id,n] of nodes) {
        const active=id===p || group(id)===g
        const related=p && (db[p].links[id] || db[id].links[p])
        n.setAttribute('opacity',!p&&!g || active || related ? 1 : .23)
        n.setAttribute('r',id===p?9:active||related?6:4.7)
      }
      for (const [a,b,line] of links) {
        const active=p?a===p||b===p:group(a)===g||group(b)===g
        line.setAttribute('stroke-opacity',active ? .86 : (p||g ? .035 : .21))
        line.setAttribute('stroke-width',active?2.4:1.2)
      }
      for (const button of key.children) button.setAttribute('aria-pressed',button.dataset.group===g)
      status.textContent=p?p+' · '+incoming[p].length+' in / '+Object.keys(db[p].links).length+' out':g?g+' files highlighted':paths.length+' files · '+edges+' connections'
      open.hidden=!p
      open.onclick=()=>select(p)
    }
    let angle=-Math.PI/2
    const gap=.058, step=(Math.PI*2-gap*(groups.length-1))/paths.length
    const xy=(a,r)=>[Math.cos(a)*r,Math.sin(a)*r]
    for (const [i,g] of groups.slice(1).entries()) {
      const members=paths.filter(p=>group(p)===g)
      const color=colors[i]
      const b=el('button',key)
      b.dataset.group=g
      b.style.setProperty('--dot',color)
      el('span',b,g)
      el('small',b,String(members.length))
      b.onclick=()=>highlight(null,b.getAttribute('aria-pressed')==='true'?null:g)
      const end=angle+members.length*step
      shape(arcs,'path',{d:'M'+xy(angle,253)+' A253 253 0 0 1 '+xy(end,253),stroke:color,'stroke-width':7,fill:'none'})
      for (const p of members) {
        const [cx,cy]=xy(angle+step/2,232)
        const n=shape(dots,'circle',{cx,cy,r:4.7,fill:color,'aria-label':p,role:'button',tabindex:0})
        shape(n,'title',{}).textContent=p
        n.onfocus=n.onclick=()=>highlight(p)
        n.ondblclick=()=>select(p)
        n.onkeydown=e=>{ if (e.key==='Enter') select(p) }
        nodes.set(p,n)
        angle+=step
      }
      angle=end+gap
    }
    for (const [to,froms] of Object.entries(incoming)) for (const from of froms) {
      const point=id=>['cx','cy'].map(k=>nodes.get(id).getAttribute(k))
      const line=shape(lines,'path',{d:'M'+point(from)+' Q0 0 '+point(to),stroke:nodes.get(from).getAttribute('fill'),fill:'none'})
      links.push([from,to,line])
    }
    highlight()
  }
  $('network').onclick=()=>network()
  $('overview').onclick=()=>select(null)
  $('browse').onclick=()=>{ browse(true); search.focus() }
  search.oninput=()=>browse(true)
  search.onkeydown=e=>{
    if (e.key==='Escape') select(selected,false)
    if (e.key==='Enter') $('matches').querySelector('button')?.click()
  }
  function route() {
    const path=location.hash.slice(5)
    if (path==='network') { network(false); $('map').scrollIntoView(); return }
    const active=location.hash.startsWith('#map/') && paths.includes(path)
    select(active?path:null,false)
    if (active) $('map').scrollIntoView()
  }
  window.addEventListener('hashchange',route)
  window.addEventListener('resize',draw)
  route()
  if (window.ResizeObserver) new ResizeObserver(draw).observe(columns)
})()
