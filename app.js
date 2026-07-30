// ===== Quant Trading App - Main Logic =====

// --- Data Processing ---
function buildStockPool() {
  const stocks = {};

  RAW_DATA.cap_main_net.forEach(s => {
    if (!stocks[s.code]) stocks[s.code] = {code: s.code, name: s.name};
    stocks[s.code].main_net_inflow = s.MainNetIn;
  });
  RAW_DATA.cap_main_5d.forEach(s => {
    if (!stocks[s.code]) stocks[s.code] = {code: s.code, name: s.name};
    stocks[s.code].main_5d_inflow = s.MainSum5d;
  });
  RAW_DATA.cap_in_days.forEach(s => {
    if (!stocks[s.code]) stocks[s.code] = {code: s.code, name: s.name};
    stocks[s.code].main_in_days = s.MainInDays;
  });
  RAW_DATA.strategy_major_force.forEach(s => {
    if (!stocks[s.code]) stocks[s.code] = {code: s.code, name: s.name};
    stocks[s.code].major_force_sig = 1;
  });
  RAW_DATA.strategy_institution.forEach(s => {
    if (!stocks[s.code]) stocks[s.code] = {code: s.code, name: s.name};
    stocks[s.code].institution_sig = 1;
  });
  RAW_DATA.cap_score.forEach(s => {
    if (!stocks[s.code]) stocks[s.code] = {code: s.code, name: s.name};
    stocks[s.code].capital_score = s.CapScore;
    stocks[s.code].comp_score = s.CompScore;
  });
  RAW_DATA.margin_in_days.forEach(s => {
    if (!stocks[s.code]) stocks[s.code] = {code: s.code, name: s.name};
    stocks[s.code].margin_in_days = s.MtInDays;
  });

  // 从 REALTIME_DATA 扩展股票池（覆盖不在 RAW_DATA 中的股票）
  Object.entries(REALTIME_DATA).forEach(([code, rt]) => {
    if (!stocks[code]) {
      stocks[code] = {code: code, name: rt.name || code};
    }
    // 填充实时行情数据（覆盖所有股票）
    const s = stocks[code];
    s.change_percent = rt.chg;
    s.change_amount = rt.change;
    s.prev_close = rt.prev_close;
    s.open = rt.open;
    s.high = rt.high;
    s.low = rt.low;
    s.turnover_rate = rt.turnover;
    s.pe_ratio = rt.pe;
    s.pb_ratio = rt.pb;
    s.market_cap = rt.mktcap;
    // 如果 REALTIME_DATA 有价格，优先使用
    if (rt.price && rt.price > 0) {
      s.price = rt.price;
    }
  });

  // Fill defaults for stocks not in REALTIME_DATA
  Object.values(stocks).forEach(s => {
    s.main_net_inflow = s.main_net_inflow || 0;
    s.main_5d_inflow = s.main_5d_inflow || 0;
    s.main_in_days = s.main_in_days || 0;
    s.capital_score = s.capital_score || 0;
    s.comp_score = s.comp_score || 0;
    s.major_force_sig = s.major_force_sig || 0;
    s.institution_sig = s.institution_sig || 0;
    s.margin_in_days = s.margin_in_days || 0;
    s.signal_count = [
      s.main_net_inflow > 0, s.main_5d_inflow > 0, s.main_in_days > 0,
      s.capital_score > 0, s.major_force_sig > 0, s.institution_sig > 0, s.margin_in_days > 0
    ].filter(Boolean).length;
    if (!s.price) s.price = MOCK_PRICES[s.code] || (10 + Math.random() * 50);
    if (!s.change_percent) s.change_percent = 0;
    if (!s.change_amount) s.change_amount = 0;
  });

  return Object.values(stocks);
}

function minMax(values) {
  const vals = values.filter(v => v !== undefined && v !== null);
  if (vals.length < 2) return values.map(() => 50);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  if (max - min < 1e-12) return values.map(() => 50);
  return values.map(v => ((v - min) / (max - min)) * 100);
}

function computeScores(stocks, customWeights) {
  const weights = customWeights || Object.fromEntries(
    Object.entries(FACTOR_WEIGHTS).map(([k, v]) => [k, v.weight])
  );

  const codes = stocks.map(s => s.code);
  const raw = {
    main_net_inflow: stocks.map(s => s.main_net_inflow),
    main_5d_inflow: stocks.map(s => s.main_5d_inflow),
    main_in_days: stocks.map(s => s.main_in_days),
    capital_score: stocks.map(s => s.capital_score),
    major_force_sig: stocks.map(s => s.major_force_sig),
    institution_sig: stocks.map(s => s.institution_sig),
    margin_in_days: stocks.map(s => s.margin_in_days),
  };

  const normalized = {};
  for (const [factor, values] of Object.entries(raw)) {
    if (factor === 'major_force_sig' || factor === 'institution_sig') {
      normalized[factor] = values.map(v => v * 100);
    } else if (factor === 'capital_score') {
      normalized[factor] = values.map(v => v);
    } else {
      normalized[factor] = minMax(values);
    }
  }

  stocks.forEach((s, i) => {
    let composite = 0;
    for (const [factor, weight] of Object.entries(weights)) {
      composite += (normalized[factor][i] || 0) * weight;
    }
    s.composite_score = Math.round(composite * 10) / 10;
    for (const factor of Object.keys(weights)) {
      s[`${factor}_norm`] = Math.round((normalized[factor][i] || 0) * 10) / 10;
    }
  });

  stocks.sort((a, b) => b.composite_score - a.composite_score);
  stocks.forEach((s, i) => s.rank = i + 1);
  return stocks;
}

function generateSignal(stock) {
  const score = stock.composite_score;
  const sig = stock.signal_count;

  if (score >= 25 && sig >= 4) return {action: 'STRONG_BUY', cn: '强烈买入', color: '#e74c3c', bg: '#fef2f2'};
  if (score >= 18 && sig >= 3) return {action: 'BUY', cn: '买入', color: '#e67e22', bg: '#fff7ed'};
  if (score >= 10 && sig >= 2) return {action: 'WATCH', cn: '关注', color: '#f39c12', bg: '#fffbeb'};
  if (score < 3) return {action: 'SELL', cn: '卖出', color: '#27ae60', bg: '#f0fdf4'};
  return {action: 'HOLD', cn: '持有', color: '#95a5a6', bg: '#f3f4f6'};
}

// 计算买入价、卖出价、止损价
function calcTradePrices(stock, signal) {
  const price = stock.price || 0;
  const high = stock.high || price;
  const low = stock.low || price;
  const dailyRange = high - low;
  // ATR近似: 当日高低差, 若为0则用3%替代
  const atr = dailyRange > 0 ? dailyRange : price * 0.03;

  let buyPrice, sellPrice, stopLoss;

  if (signal.action === 'STRONG_BUY') {
    // 强烈买入: 现价下方0.5%挂单买入
    buyPrice = price * 0.995;
    // 止盈: max(2.5倍ATR, 6%涨幅)
    const gain = Math.max(atr * 2.5, price * 0.06);
    sellPrice = price + gain;
    // 止损: max(1.5倍ATR, 3%跌幅)
    const loss = Math.max(atr * 1.5, price * 0.03);
    stopLoss = price - loss;
  } else if (signal.action === 'BUY') {
    // 买入: 现价下方1.5%挂单买入
    buyPrice = price * 0.985;
    // 止盈: max(2倍ATR, 4%涨幅)
    const gain = Math.max(atr * 2, price * 0.04);
    sellPrice = price + gain;
    // 止损: max(1倍ATR, 2.5%跌幅)
    const loss = Math.max(atr * 1, price * 0.025);
    stopLoss = price - loss;
  } else {
    return null;
  }

  const profitPct = (sellPrice - buyPrice) / buyPrice * 100;
  const lossPct = (stopLoss - buyPrice) / buyPrice * 100;
  const ratio = Math.abs(profitPct / lossPct);

  return {
    buyPrice: Math.round(buyPrice * 100) / 100,
    sellPrice: Math.round(sellPrice * 100) / 100,
    stopLoss: Math.round(stopLoss * 100) / 100,
    profitPct: Math.round(profitPct * 10) / 10,
    lossPct: Math.round(lossPct * 10) / 10,
    ratio: Math.round(ratio * 10) / 10,
  };
}

// ===== 涨乐条件单模板（② 半自动交易：选股→条件单→手动确认）=====
// 生成可在「涨乐财富通 - 条件单」直接照填的纯文本
function buildConditionOrderText(stock) {
  const tp = calcTradePrices(stock, generateSignal(stock));
  if (!tp) return null;
  const code = stock.code || '';
  const name = stock.name || '';
  const price = (stock.price || 0).toFixed(2);
  // 建议仓位：单笔风险预算 1.5% ÷ 止损幅度，下限5%、上限40%
  const riskBudget = 1.5;
  let posPct = Math.min(riskBudget / Math.abs(tp.lossPct), 0.4) * 100;
  posPct = Math.max(5, Math.round(posPct));
  return [
    `【涨乐条件单】${name} (${code})`,
    `当前价 ¥${price}`,
    ``,
    `① 买入条件单（价格条件·买入）`,
    `   触发：最新价 ≤ ¥${tp.buyPrice.toFixed(2)}`,
    `   委托：限价买入 ¥${tp.buyPrice.toFixed(2)}`,
    `   数量：自选（建议仓位约 ${posPct}%）`,
    ``,
    `② 止盈条件单（价格条件·卖出）`,
    `   触发：最新价 ≥ ¥${tp.sellPrice.toFixed(2)}（+${tp.profitPct.toFixed(1)}%）`,
    `   委托：限价卖出 ¥${tp.sellPrice.toFixed(2)}`,
    ``,
    `③ 止损条件单（止损·卖出）`,
    `   触发：最新价 ≤ ¥${tp.stopLoss.toFixed(2)}（${tp.lossPct.toFixed(1)}%）`,
    `   委托：限价卖出 ¥${tp.stopLoss.toFixed(2)}`,
    ``,
    `盈亏比 ${tp.ratio.toFixed(1)}:1 · 仅作条件单填写参考`,
  ].join('\n');
}

// 复制条件单到剪贴板（① 提醒 + ② 条件单 联动）
function copyConditionOrder(code) {
  const stock = allStocks.find(s => s.code === code);
  if (!stock) { showToast('未找到该股票'); return; }
  const text = buildConditionOrderText(stock);
  if (!text) { showToast('该股票暂无买入信号，无法生成条件单'); return; }
  const done = () => showToast('📋 条件单已复制，去涨乐粘贴');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
  } else {
    fallbackCopy(text, done);
  }
}

function fallbackCopy(text, cb) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    if (cb) cb();
  } catch (e) {
    showToast('复制失败，请长按文本手动复制');
  }
}

function getAdvice(stock, signal) {
  const n = stock.name, c = stock.code, s = stock.composite_score;
  if (signal.action === 'STRONG_BUY')
    return `${n}(${c}) 资金面多重共振，综合得分 ${s}，主力连续流入${stock.main_in_days}天，建议逢低介入，仓位 15-20%`;
  if (signal.action === 'BUY')
    return `${n}(${c}) 资金面偏多，综合得分 ${s}，建议分批建仓，仓位 8-12%`;
  if (signal.action === 'WATCH')
    return `${n}(${c}) 部分资金信号触发，综合得分 ${s}，建议加入自选观察`;
  if (signal.action === 'SELL')
    return `${n}(${c}) 资金面转弱，综合得分 ${s}，如持有建议减仓`;
  return `${n}(${c}) 信号中性，综合得分 ${s}，建议持有观望`;
}

function getRisk(stock) {
  const risks = [];
  if ((stock.comp_score || 100) < 60) risks.push('基本面评分偏低');
  if (stock.main_in_days === 0 && stock.main_net_inflow === 0) risks.push('无持续主力流入');
  if (stock.main_5d_inflow > 0 && stock.main_net_inflow < 0) risks.push('5日累计流入但单日流出');
  if (stock.comp_score > 0 && stock.comp_score < 50) risks.push('综合基本面较弱');
  return risks.length ? risks.join('；') : '暂无明显风险信号';
}

// --- State ---
let allStocks = [];
let displayStocks = [];
let currentStock = null;
let currentTradeType = 'buy';
let portfolio = loadPortfolio();
let autoRefreshEnabled = true;
let autoRefreshTimer = null;
let lastRefreshTime = null;
let isRefreshing = false;

// 实时行情刷新 - 从东方财富批量获取最新价格
// 按标的自身信号重算买卖点（刷新联动用，不依赖全局信号体系）
function recalcTradePrices(s) {
  const price = s.price || 0;
  const atr = (s.high - s.low > 0) ? (s.high - s.low) : (price * 0.03);
  const r2 = v => Math.round(v * 100) / 100;
  if (s.scan_signal === 'STRONG_BUY') {
    s.buy_price = r2(price * 0.995);
    s.sell_price = r2(price + Math.max(atr * 2.5, price * 0.06));
    s.stop_loss = r2(price - Math.max(atr * 1.5, price * 0.03));
  } else if (s.scan_signal === 'BUY') {
    s.buy_price = r2(price * 0.985);
    s.sell_price = r2(price + Math.max(atr * 2, price * 0.04));
    s.stop_loss = r2(price - Math.max(atr * 1, price * 0.025));
  } else if (s.macdState) {
    s.buy_price = r2(price * 0.995);
    s.sell_price = r2(price + Math.max(atr * 2.5, price * 0.06));
    s.stop_loss = r2(price - Math.max(atr * 1.5, price * 0.03));
  }
}

function refreshRealtimePrices() {
  if (isRefreshing) return;
  isRefreshing = true;
  
  // 构建secid列表（含扫描结果标的，实现刷新联动 P0-1）
  const secids = [];
  const _seen = new Set();
  const _add = (code) => {
    if (!code || _seen.has(code)) return;
    _seen.add(code);
    const num = code.substring(2);
    const market = code.startsWith('sh') ? '1' : '0';
    secids.push(market + '.' + num);
  };
  allStocks.forEach(s => _add(s.code));
  if (scanResults) scanResults.forEach(s => _add(s.code));
  if (macdResults) macdResults.forEach(s => _add(s.code));
  
  // 分批获取 (每批80只)
  const batchSize = 80;
  const batches = [];
  for (let i = 0; i < secids.length; i += batchSize) {
    batches.push(secids.slice(i, i + batchSize));
  }
  
  let completed = 0;
  const totalBatches = batches.length;
  
  batches.forEach((batchSecids, idx) => {
    const url = `https://push2his.eastmoney.com/api/qt/ulist.np/get?fltt=2&fields=f2,f3,f4,f5,f6,f8,f9,f12,f13,f15,f16,f17,f18,f20,f23&secids=${batchSecids.join(',')}`;
    
    fetch(url)
      .then(resp => resp.json())
      .then(data => {
        if (data && data.data && data.data.diff) {
          data.data.diff.forEach(item => {
            const market = item.f13 === 1 ? 'sh' : 'sz';
            const code = market + item.f12;
            const price = (item.f2 || 0);
            const chg = (item.f3 || 0);
            const changeAmount = (item.f4 || 0);
            const high = (item.f15 || 0);
            const low = (item.f16 || 0);
            const open = (item.f17 || 0);
            const prevClose = (item.f18 || 0);
            const turnover = (item.f8 || 0);
            const pe = (item.f9 || 0);
            const pb = (item.f23 || 0);
            const mktcap = item.f20 ? Math.round(item.f20 / 100000000 * 100) / 100 : 0;

            const stock = allStocks.find(s => s.code === code);
            if (stock) {
              stock.price = price;
              stock.change_percent = chg;
              stock.change_amount = changeAmount;
              stock.high = high;
              stock.low = low;
              stock.open = open;
              stock.prev_close = prevClose;
              stock.turnover_rate = turnover;
              stock.pe_ratio = pe;
              stock.pb_ratio = pb;
              stock.market_cap = mktcap;
              if (typeof REALTIME_DATA !== 'undefined') {
                REALTIME_DATA[code] = {
                  price, chg, change: changeAmount,
                  prev_close: prevClose, open, high, low,
                  turnover, pe, pb, mktcap
                };
              }
            }
            // P0-1: 联动扫描结果（资金流 + MACD），刷新价并重建买卖点
            const sr = scanResults.find(s => s.code === code);
            if (sr) { sr.price = price; sr.chg = chg; sr.high = high; sr.low = low; recalcTradePrices(sr); }
            const mr = macdResults.find(s => s.code === code);
            if (mr) { mr.price = price; mr.chg = chg; mr.high = high; mr.low = low; recalcTradePrices(mr); }
          });
        }
      })
      .catch(err => { /* 静默处理 */ })
      .finally(() => {
        completed++;
        if (completed === totalBatches) {
          isRefreshing = false;
          lastRefreshTime = new Date().toLocaleTimeString('zh-CN', {hour:'2-digit', minute:'2-digit', second:'2-digit'});
          // 重新计算分数
          const weights = loadWeights();
          allStocks = computeScores(buildStockPool(), weights);
          // 重新渲染当前页面
          const activeTab = document.querySelector('.tab-item.active');
          if (activeTab) {
            const tabId = activeTab.getAttribute('data-tab');
            if (tabId === 'home') renderHome();
            else if (tabId === 'stocks') renderStocks();
            else if (tabId === 'signals') renderSignals();
            else if (tabId === 'portfolio') renderPortfolio();
            else if (tabId === 'scan') renderScan();
          }
          refreshHomeMacdWidget();
          showToast('行情已刷新 ' + lastRefreshTime);
        }
      });
  });
}

function manualRefresh() {
  if (isRefreshing) { showToast('正在刷新中...'); return; }
  showToast('开始刷新行情...');
  refreshRealtimePrices();
}

function toggleAutoRefresh() {
  autoRefreshEnabled = !autoRefreshEnabled;
  if (autoRefreshEnabled) {
    startAutoRefresh();
    showToast('自动刷新已开启 (每60秒)');
  } else {
    stopAutoRefresh();
    showToast('自动刷新已关闭');
  }
  // 更新显示
  const activeTab = document.querySelector('.tab-item.active');
  if (activeTab && activeTab.getAttribute('data-tab') === 'home') renderHome();
}

function startAutoRefresh() {
  stopAutoRefresh();
  if (!autoRefreshEnabled) return;
  // P0-2: 交易时段60s，非交易时段降频至5min（省配额、防限流）
  const tick = () => {
    refreshRealtimePrices();
    autoRefreshTimer = setTimeout(tick, isMarketOpen() ? 60000 : 300000);
  };
  autoRefreshTimer = setTimeout(tick, isMarketOpen() ? 60000 : 300000);
}

function stopAutoRefresh() {
  if (autoRefreshTimer) {
    clearInterval(autoRefreshTimer);
    clearTimeout(autoRefreshTimer);
    autoRefreshTimer = null;
  }
}

function loadPortfolio() {
  try { return JSON.parse(localStorage.getItem('quant_portfolio') || '[]'); }
  catch(e) { return []; }
}
function savePortfolio() {
  localStorage.setItem('quant_portfolio', JSON.stringify(portfolio));
}
function loadWeights() {
  try { return JSON.parse(localStorage.getItem('quant_weights') || 'null'); }
  catch(e) { return null; }
}
function saveWeights(w) {
  localStorage.setItem('quant_weights', JSON.stringify(w));
}

// --- Navigation ---
function switchTab(tabId) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab-item').forEach(t => t.classList.remove('active'));
  document.getElementById('page-' + tabId).classList.add('active');
  document.querySelector(`.tab-item[data-tab="${tabId}"]`).classList.add('active');

  const titles = {home:'量化选股', stocks:'候选股池', scan:'全市场扫描', signals:'买卖信号', portfolio:'模拟持仓', settings:'设置'};
  document.getElementById('header-title').textContent = titles[tabId];

  if (tabId === 'home') renderHome();
  if (tabId === 'stocks') renderStocks();
  if (tabId === 'scan') renderScan();
  if (tabId === 'signals') renderSignals();
  if (tabId === 'portfolio') renderPortfolio();
  if (tabId === 'settings') renderSettings();

  window.scrollTo(0, 0);
}

// --- Home Page ---
function renderHome() {
  const signals = allStocks.map(s => ({...s, sig: generateSignal(s)}));
  const buyCount = signals.filter(s => s.sig.action === 'STRONG_BUY' || s.sig.action === 'BUY').length;
  const watchCount = signals.filter(s => s.sig.action === 'WATCH').length;
  const sellCount = signals.filter(s => s.sig.action === 'SELL').length;
  const holdCount = signals.filter(s => s.sig.action === 'HOLD').length;

  const totalValue = portfolio.reduce((sum, h) => sum + h.shares * h.buyPrice, 0);
  const currentValue = portfolio.reduce((sum, h) => {
    const stock = allStocks.find(s => s.code === h.code);
    const price = stock ? stock.price : h.buyPrice;
    return sum + h.shares * price;
  }, 0);
  const pnl = currentValue - totalValue;
  const pnlPct = totalValue > 0 ? (pnl / totalValue * 100) : 0;

  // Market overview - 涨跌统计
  const upCount = allStocks.filter(s => s.change_percent > 0).length;
  const downCount = allStocks.filter(s => s.change_percent < 0).length;
  const flatCount = allStocks.filter(s => s.change_percent === 0).length;
  const avgChg = allStocks.length > 0 ? (allStocks.reduce((sum, s) => sum + s.change_percent, 0) / allStocks.length) : 0;

  let html = `
    <div class="welcome-card">
      <div class="greeting">量化选股系统</div>
      <div class="sub">A股资金流+情绪 7因子模型 | ${DATA_UPDATE_DATE || new Date().toLocaleDateString('zh-CN')}</div>
      <div style="display:flex;align-items:center;justify-content:space-between;margin-top:4px;font-size:11px;opacity:0.8;">
        <div style="display:flex;align-items:center;gap:6px;">
          <span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:#4ade80;animation:pulse 2s infinite;"></span>
          <span id="last-refresh-time">最后刷新: ${lastRefreshTime || '刚刚'}</span>
        </div>
        <div style="display:flex;gap:8px;">
          <span id="auto-refresh-status" style="opacity:0.7;">${autoRefreshEnabled ? '自动刷新(60s)' : '自动刷新关'}</span>
          <span style="cursor:pointer;text-decoration:underline;" onclick="toggleAutoRefresh()">${autoRefreshEnabled ? '关闭' : '开启'}</span>
          <span style="cursor:pointer;text-decoration:underline;" onclick="manualRefresh()">刷新</span>
        </div>
      </div>
      <div class="stats">
        <div class="stat-item"><div class="stat-val">${allStocks.length}</div><div class="stat-label">候选股票</div></div>
        <div class="stat-item"><div class="stat-val">${buyCount}</div><div class="stat-label">买入信号</div></div>
        <div class="stat-item"><div class="stat-val">${portfolio.length}</div><div class="stat-label">持仓数量</div></div>
      </div>
    </div>

    <div class="card">
      <div class="card-title"><i class="fas fa-chart-pie"></i> 信号分布</div>
      <div class="signal-summary">
        <div class="signal-pill buy"><span class="count">${buyCount}</span>买入</div>
        <div class="signal-pill watch"><span class="count">${watchCount}</span>关注</div>
        <div class="signal-pill hold"><span class="count">${holdCount}</span>持有</div>
        <div class="signal-pill sell"><span class="count">${sellCount}</span>卖出</div>
      </div>
    </div>

    <div class="card">
      <div class="card-title"><i class="fas fa-chart-bar"></i> 市场概况</div>
      <div style="display:flex;justify-content:space-around;text-align:center;padding:8px 0;">
        <div>
          <div style="font-size:22px;font-weight:700;color:var(--red);">${upCount}</div>
          <div style="font-size:11px;color:var(--text-secondary);">上涨</div>
        </div>
        <div>
          <div style="font-size:22px;font-weight:700;color:var(--text-light);">${flatCount}</div>
          <div style="font-size:11px;color:var(--text-secondary);">平盘</div>
        </div>
        <div>
          <div style="font-size:22px;font-weight:700;color:var(--green);">${downCount}</div>
          <div style="font-size:11px;color:var(--text-secondary);">下跌</div>
        </div>
        <div>
          <div style="font-size:22px;font-weight:700;color:${avgChg >= 0 ? 'var(--red)' : 'var(--green)'};">${avgChg >= 0 ? '+' : ''}${avgChg.toFixed(2)}%</div>
          <div style="font-size:11px;color:var(--text-secondary);">平均涨幅</div>
        </div>
      </div>
    </div>

    <div id="home-macd-signals">${renderHomeMacdSignals()}</div>
    <div id="home-tailend-signals">${renderHomeTailendSignals()}</div>
  `;

  if (portfolio.length > 0) {
    html += `
      <div class="card">
        <div class="card-title"><i class="fas fa-wallet"></i> 持仓概览</div>
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div>
            <div style="font-size:24px;font-weight:700;">¥${currentValue.toFixed(0)}</div>
            <div style="font-size:12px;color:var(--text-secondary);">当前市值</div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:20px;font-weight:700;color:${pnl >= 0 ? 'var(--red)' : 'var(--green)'}">${pnl >= 0 ? '+' : ''}${pnl.toFixed(0)}</div>
            <div style="font-size:12px;color:${pnl >= 0 ? 'var(--red)' : 'var(--green)'}">${pnl >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%</div>
          </div>
        </div>
      </div>
    `;
  }

  // Top 5 stocks
  html += `<div class="card"><div class="card-title"><i class="fas fa-trophy"></i> Top 5 候选</div>`;
  allStocks.slice(0, 5).forEach(s => {
    const sig = generateSignal(s);
    html += `
      <div class="stock-row" onclick="openStockDetail('${s.code}')">
        <div style="width:28px;text-align:center;font-weight:700;color:var(--primary);">${s.rank}</div>
        <div class="stock-info">
          <div class="stock-name">${s.name}</div>
          <div class="stock-code">${s.code} | ${s.signal_count}/7信号</div>
        </div>
        <div style="text-align:right;min-width:65px;">
          <div style="font-weight:700;font-size:14px;color:${s.change_percent >= 0 ? 'var(--red)' : 'var(--green)'};">¥${s.price.toFixed(2)}</div>
          <div style="font-size:10px;color:${s.change_percent >= 0 ? 'var(--red)' : 'var(--green)'};">${s.change_percent >= 0 ? '+' : ''}${s.change_percent.toFixed(2)}%</div>
        </div>
        <span class="stock-signal" style="background:${sig.bg};color:${sig.color}">${sig.cn}</span>
        <div class="stock-score" style="color:${sig.color}">${s.composite_score}</div>
      </div>
    `;
  });
  html += `</div>`;

  // Quick actions
  html += `
    <div class="card">
      <div class="card-title"><i class="fas fa-bolt"></i> 快捷操作</div>
      <div style="display:flex;gap:8px;">
        <div class="chip active" style="flex:1;text-align:center;padding:10px;" onclick="switchTab('signals')">查看信号</div>
        <div class="chip" style="flex:1;text-align:center;padding:10px;background:var(--primary);color:white;border-color:var(--primary);" onclick="switchTab('stocks')">浏览股池</div>
      </div>
    </div>
    <div class="disclaimer-text" style="margin-top:12px;">
      <strong>风险提示</strong> 本系统仅提供基于公开数据的量化筛选结果，不构成投资建议。投资有风险，决策需谨慎。
    </div>
  `;

  document.getElementById('page-home').innerHTML = html;

  // 首次进入首页自动触发一次金叉扫描（不限交易时段，用缓存兜底，填充信号卡片）
  if (!macdHomeAttempted && macdResults.length === 0 && macdDeadResults.length === 0 && !macdLoading) {
    macdHomeAttempted = true;
    scanMacd();
  }
  // 首次进入首页自动触发一次尾盘选股（用缓存兜底，填充尾盘卡片）
  if (!tailendHomeAttempted && tailendResults.length === 0 && !tailendLoading) {
    tailendHomeAttempted = true;
    scanTailend();
  }
}

// --- Stocks Page ---
let stockFilter = 'all';
let stockSearch = '';

function renderStocks() {
  let html = `
    <div class="search-bar">
      <input type="text" placeholder="搜索股票名称或代码..." value="${stockSearch}" oninput="onStockSearch(this.value)">
    </div>
    <div class="filter-chips">
      <div class="chip ${stockFilter==='all'?'active':''}" onclick="setStockFilter('all')">全部</div>
      <div class="chip ${stockFilter==='buy'?'active':''}" onclick="setStockFilter('buy')">买入</div>
      <div class="chip ${stockFilter==='watch'?'active':''}" onclick="setStockFilter('watch')">关注</div>
      <div class="chip ${stockFilter==='strong'?'active':''}" onclick="setStockFilter('strong')">高分</div>
      <div class="chip ${stockFilter==='multi'?'active':''}" onclick="setStockFilter('multi')">多信号</div>
    </div>
    <div class="stock-list">
  `;

  let filtered = allStocks.filter(s => {
    if (stockSearch) {
      const q = stockSearch.toLowerCase();
      if (!s.name.toLowerCase().includes(q) && !s.code.toLowerCase().includes(q)) return false;
    }
    const sig = generateSignal(s);
    if (stockFilter === 'buy' && sig.action !== 'STRONG_BUY' && sig.action !== 'BUY') return false;
    if (stockFilter === 'watch' && sig.action !== 'WATCH') return false;
    if (stockFilter === 'strong' && s.composite_score < 20) return false;
    if (stockFilter === 'multi' && s.signal_count < 3) return false;
    return true;
  });

  if (filtered.length === 0) {
    html += `<div class="empty-state"><div class="empty-icon">🔍</div><div class="empty-text">没有匹配的股票</div></div>`;
  } else {
    filtered.forEach(s => {
      const sig = generateSignal(s);
      const isInPortfolio = portfolio.some(h => h.code === s.code);
      html += `
        <div class="stock-row" onclick="openStockDetail('${s.code}')">
          <div style="width:28px;text-align:center;font-weight:700;color:${s.rank <= 5 ? 'var(--primary)' : 'var(--text-light)'};">${s.rank}</div>
          <div class="stock-info">
            <div class="stock-name">${s.name} ${isInPortfolio ? '<span style="font-size:10px;color:var(--red);">●持</span>' : ''}</div>
            <div class="stock-code">${s.code} | ${s.signal_count}/7信号</div>
          </div>
          <div style="text-align:right;min-width:70px;">
            <div style="font-weight:700;font-size:15px;color:${s.change_percent >= 0 ? 'var(--red)' : 'var(--green)'};">¥${s.price.toFixed(2)}</div>
            <div style="font-size:11px;color:${s.change_percent >= 0 ? 'var(--red)' : 'var(--green)'};">${s.change_percent >= 0 ? '+' : ''}${s.change_percent.toFixed(2)}%</div>
          </div>
          <span class="stock-signal" style="background:${sig.bg};color:${sig.color}">${sig.cn}</span>
          <div class="stock-score" style="color:${sig.color}">${s.composite_score}</div>
        </div>
      `;
    });
  }

  html += `</div>`;
  document.getElementById('page-stocks').innerHTML = html;
}

function onStockSearch(val) {
  stockSearch = val;
  renderStocks();
  // Restore focus
  const input = document.querySelector('.search-bar input');
  if (input) { input.focus(); input.setSelectionRange(val.length, val.length); }
}

function setStockFilter(f) {
  stockFilter = f;
  renderStocks();
}

// --- Market Scanner ---
let scanResults = [];
let scanLoading = false;
let lastScanTime = null;
let autoScanTimer = null;
let autoScanEnabled = true;

// --- MACD 金叉 + 净流入 扫描模块状态 ---
let scanMode = 'flow';          // 'flow' = 资金流扫描; 'macd' = MACD金叉+净流入
let macdResults = [];           // 金叉候选股数组
let macdLoading = false;        // 防止重复扫描
let lastMacdTime = null;        // 最近扫描时间
const MACD_CANDIDATES = 50;     // 取全市场主力净流入 TOP N 作为候选
const MACD_KLINE_LMT = 60;      // 每只候选股拉取的日K数量
let macdAutoScanEnabled = true; // MACD 模式交易时段自动刷新开关
let macdDeadResults = [];       // 净流入为正但死叉（背离预警）候选
let macdHomeAttempted = false;  // 首页本次会话是否已尝试过自动金叉扫描
let homeMacdFilter = 'all';     // 首页金叉卡片筛选: 'all' | 'above'(仅零轴上)
const MACD_AUTOSCAN_MS = 60000; // MACD 自动刷新间隔(毫秒)

// --- 尾盘选股模式 (tailend) ---
let tailendResults = [];        // 尾盘选股结果数组
let tailendLoading = false;     // 防止重复扫描
let tailendHomeAttempted = false; // 首页本次会话是否已尝试过尾盘自动扫描
let tailendAutoScanEnabled = true; // 尾盘时段自动扫描开关
let lastTailendTime = null;     // 最后尾盘扫描时间
const TAILEND_KLINE_LMT = 30;   // 日K取30根（够算MA20）

// --- MACD 金叉信号提醒 ---
let macdAlertEnabled = false;   // 是否开启金叉提醒
let macdKnownGolden = {};       // 已知金叉集合 {code:true}（去重，避免重复提醒）
let macdBaselineSet = false;    // 是否已建立首次基线（首次扫描只建基线不提醒）

// 从本地存储恢复已知金叉集合
(function loadMacdKnown() {
  try {
    const saved = localStorage.getItem('macdKnownGolden');
    if (saved) { macdKnownGolden = JSON.parse(saved) || {}; macdBaselineSet = Object.keys(macdKnownGolden).length > 0; }
  } catch (e) {}
})();

function saveMacdKnown() {
  try { localStorage.setItem('macdKnownGolden', JSON.stringify(macdKnownGolden)); } catch (e) {}
}

// --- 扫描结果本地缓存（让 App 打开即有数据、不空白、抗限流）---
let lastFlowScanTs = 0;   // 上次资金流扫描时间戳(ms)
let lastMacdScanTs = 0;   // 上次金叉扫描时间戳(ms)
const SCAN_CACHE_KEY = 'quant_scan_cache_v2';

// 仅保留渲染所需字段，剔除体积大的 macd 数组
function slimMacd(s) {
  return {
    code: s.code, name: s.name, price: s.price, chg: s.chg, high: s.high, low: s.low,
    main_net: s.main_net, main_net_wan: s.main_net_wan, main_days: s.main_days,
    macd_score: s.macd_score, buy_price: s.buy_price, sell_price: s.sell_price, stop_loss: s.stop_loss,
    macdState: s.macdState
  };
}
function slimFlow(s) {
  return {
    code: s.code, name: s.name, price: s.price, chg: s.chg, high: s.high, low: s.low,
    main_net: s.main_net, main_net_wan: s.main_net_wan, main_5d: s.main_5d, main_5d_wan: s.main_5d_wan,
    main_days: s.main_days, turnover: s.turnover, scan_score: s.scan_score, scan_signal: s.scan_signal,
    buy_price: s.buy_price, sell_price: s.sell_price, stop_loss: s.stop_loss
  };
}

function persistScanCache() {
  try {
    localStorage.setItem(SCAN_CACHE_KEY, JSON.stringify({
      t: Date.now(),
      flow: scanResults.map(slimFlow),
      golden: macdResults.map(slimMacd),
      dead: macdDeadResults.map(slimMacd),
      tailend: tailendResults.map(slimTailend),
      lastMacdTime, lastScanTime, lastTailendTime
    }));
  } catch (e) {}
}

function loadScanCache() {
  try {
    const raw = localStorage.getItem(SCAN_CACHE_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (Array.isArray(d.flow)) scanResults = d.flow;
    if (Array.isArray(d.golden)) macdResults = d.golden;
    if (Array.isArray(d.dead)) macdDeadResults = d.dead;
    if (Array.isArray(d.tailend)) tailendResults = d.tailend;
    if (d.lastMacdTime) lastMacdTime = d.lastMacdTime;
    if (d.lastScanTime) lastScanTime = d.lastScanTime;
    if (d.lastTailendTime) lastTailendTime = d.lastTailendTime;
    // 用缓存金叉重建已知集合，避免恢复后误报提醒
    macdResults.forEach(s => { if (s.code) macdKnownGolden[s.code] = true; });
    if (macdResults.length) macdBaselineSet = true;
    lastFlowScanTs = d.t || 0;
    lastMacdScanTs = d.t || 0;
    return true;
  } catch (e) { return false; }
}

// 交易时间判断
function isMarketOpen() {
  const now = new Date();
  const day = now.getDay();
  if (day === 0 || day === 6) return false; // 周末
  const h = now.getHours();
  const m = now.getMinutes();
  const t = h * 60 + m;
  // 9:25-11:30, 13:00-15:00
  if (t >= 565 && t <= 690) return true;
  if (t >= 780 && t <= 900) return true;
  return false;
}

// ===== MACD 指标计算 (EMA12/EMA26/DIF/DEA/柱) =====
function calcMacd(closes) {
  if (!closes || closes.length < 2) return { dif: [], dea: [], bar: [] };
  // EMA(n)
  const ema = (arr, n) => {
    const k = 2 / (n + 1);
    const out = [arr[0]];
    for (let i = 1; i < arr.length; i++) {
      out.push(arr[i] * k + out[i - 1] * (1 - k));
    }
    return out;
  };
  const ema12 = ema(closes, 12);
  const ema26 = ema(closes, 26);
  const dif = closes.map((_, i) => ema12[i] - ema26[i]);
  const dea = ema(dif, 9);
  const bar = dif.map((v, i) => 2 * (v - dea[i]));
  return { dif, dea, bar };
}

// 分析 MACD 当前状态
function analyzeMacd(closes) {
  const { dif, dea, bar } = calcMacd(closes);
  const n = dif.length;
  if (n < 2) return { dif: 0, dea: 0, bar: 0, inGolden: false, above: false, daysSinceGolden: null, fresh: false };
  let golden = [];
  let dead = [];
  for (let i = 1; i < n; i++) {
    if (dif[i - 1] <= dea[i - 1] && dif[i] > dea[i]) golden.push(i);
    else if (dif[i - 1] >= dea[i - 1] && dif[i] < dea[i]) dead.push(i);
  }
  const ld = dif[n - 1], le = dea[n - 1], lb = bar[n - 1];
  const inGolden = ld > le;          // 当前 DIF 在 DEA 之上 → 金叉状态
  const above = ld > 0;              // DIF 在零轴之上 → 强势
  const lastGoldenIdx = golden.length ? golden[golden.length - 1] : null;
  const daysSinceGolden = lastGoldenIdx != null ? (n - 1 - lastGoldenIdx) : null;
  const fresh = daysSinceGolden != null && daysSinceGolden <= 8; // 8 交易日内为新鲜金叉
  return {
    dif: ld, dea: le, bar: lb,
    inGolden, above, daysSinceGolden, fresh
  };
}

// 全市场扫描
async function scanMarket() {
  if (scanLoading) return;
  scanLoading = true;
  
  const scanBtn = document.getElementById('scan-btn');
  if (scanBtn) scanBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> 扫描中...';
  
  try {
    // 并发请求4个维度
    const fs = 'm:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23,m:0+t:81+s:2048';
    const fields = 'f2,f3,f4,f5,f6,f8,f9,f12,f13,f14,f15,f16,f17,f18,f20,f23,f62,f164,f184';
    const base = 'https://push2his.eastmoney.com/api/qt/clist/get';
    
    const [resNet, res5d, resDays, resChg] = await Promise.all([
      fetch(`${base}?fid=f62&poles=1&pz=100&pn=1&np=1&fltt=2&invt=2&fs=${fs}&fields=${fields}`).then(r => r.json()).catch(() => null),
      fetch(`${base}?fid=f164&poles=1&pz=100&pn=1&np=1&fltt=2&invt=2&fs=${fs}&fields=${fields}`).then(r => r.json()).catch(() => null),
      fetch(`${base}?fid=f184&poles=1&pz=100&pn=1&np=1&fltt=2&invt=2&fs=${fs}&fields=${fields}`).then(r => r.json()).catch(() => null),
      fetch(`${base}?fid=f3&poles=1&pz=100&pn=1&np=1&fltt=2&invt=2&fs=${fs}&fields=${fields}`).then(r => r.json()).catch(() => null),
    ]);
    
    // 合并所有股票
    const stockMap = {};
    
    const processDiff = (data) => {
      if (!data || !data.data || !data.data.diff) return;
      data.data.diff.forEach(item => {
        const f12 = item.f12;
        if (!f12) return;
        const prefix = item.f13 === 1 ? 'sh' : 'sz';
        const code = prefix + f12;
        
        if (!stockMap[code]) {
          stockMap[code] = {
            code: code,
            name: item.f14 || '',
            price: item.f2 || 0,
            chg: item.f3 || 0,
            change: item.f4 || 0,
            volume: item.f5 || 0,
            amount: item.f6 || 0,
            turnover: item.f8 || 0,
            pe: item.f9 || 0,
            high: item.f15 || 0,
            low: item.f16 || 0,
            open: item.f17 || 0,
            prev_close: item.f18 || 0,
            mktcap: item.f20 ? Math.round(item.f20 / 100000000 * 100) / 100 : 0,
            pb: item.f23 || 0,
            main_net: item.f62 || 0,
            main_5d: item.f164 || 0,
            main_days: item.f184 || 0,
          };
        } else {
          // 合并数据 (取较大值)
          const s = stockMap[code];
          if (item.f62 && item.f62 > 0) s.main_net = Math.max(s.main_net, item.f62);
          if (item.f164 && item.f164 > 0) s.main_5d = Math.max(s.main_5d, item.f164);
          if (item.f184 && item.f184 > 0) s.main_days = Math.max(s.main_days, item.f184);
        }
      });
    };
    
    processDiff(resNet);
    processDiff(res5d);
    processDiff(resDays);
    processDiff(resChg);
    
    // 转为数组并过滤
    let stocks = Object.values(stockMap).filter(s => 
      s.price > 0 && s.price !== '-' && typeof s.price === 'number' &&
      !String(s.name).startsWith('退') && !String(s.name).startsWith('ST') && !String(s.name).startsWith('*ST')
    );
    
    if (stocks.length === 0) {
      showToast('暂无实时数据（非交易时间或数据未更新）· 已保留上次缓存');
      renderScanResults();   // 保留本地缓存兜底，不覆盖
      return;
    }
    
    // 简化评分模型
    stocks = computeScanScores(stocks);
    
    // 取 TOP 30
    scanResults = stocks.slice(0, 30);
    
    lastScanTime = new Date().toLocaleTimeString('zh-CN', {hour:'2-digit', minute:'2-digit', second:'2-digit'});
    
    const buyCount = scanResults.filter(s => s.scan_signal === 'STRONG_BUY' || s.scan_signal === 'BUY').length;
    showToast(`扫描完成: ${scanResults.length}只候选, ${buyCount}只买入信号`);
    
  } catch (err) {
    showToast('扫描失败: ' + (err.message || '网络错误'));
  } finally {
    scanLoading = false;
    if (scanBtn) scanBtn.innerHTML = '<i class="fas fa-redo"></i> 立即扫描';
    renderScanResults();
    lastFlowScanTs = Date.now();
    persistScanCache();
  }
}

// 简化评分模型
function computeScanScores(stocks) {
  if (stocks.length === 0) return stocks;
  
  const minMax = (arr) => {
    const vals = arr.filter(v => v > 0);
    if (vals.length < 2) return arr.map(() => 0);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    if (max - min < 1e-12) return arr.map(() => 50);
    return arr.map(v => v > 0 ? ((v - min) / (max - min)) * 100 : 0);
  };
  
  const nets = stocks.map(s => s.main_net);
  const fived = stocks.map(s => s.main_5d);
  const days = stocks.map(s => s.main_days);
  const chgs = stocks.map(s => s.chg);
  const turns = stocks.map(s => s.turnover);
  
  const nNet = minMax(nets);
  const n5d = minMax(fived);
  const nDays = minMax(days);
  const nChg = minMax(chgs);
  const nTurn = minMax(turns);
  
  stocks.forEach((s, i) => {
    // 加权评分
    s.scan_score = Math.round(
      nNet[i] * 0.35 +   // 主力净流入
      n5d[i] * 0.25 +    // 5日累计
      nDays[i] * 0.15 +  // 连续天数
      nChg[i] * 0.15 +   // 涨跌幅
      nTurn[i] * 0.10    // 换手率
    );
    
    // 信号生成
    const netPositive = s.main_net > 0;
    const fivedPositive = s.main_5d > 0;
    const daysPositive = s.main_days > 0;
    const sigCount = [netPositive, fivedPositive, daysPositive, s.chg > 0, s.turnover > 1].filter(Boolean).length;
    
    if (s.scan_score >= 60 && sigCount >= 4) s.scan_signal = 'STRONG_BUY';
    else if (s.scan_score >= 40 && sigCount >= 3) s.scan_signal = 'BUY';
    else if (s.scan_score >= 25 && sigCount >= 2) s.scan_signal = 'WATCH';
    else s.scan_signal = 'HOLD';
    
    // 交易价格 (复用逻辑)
    const dailyRange = s.high - s.low;
    const atr = dailyRange > 0 ? dailyRange : s.price * 0.03;
    
    if (s.scan_signal === 'STRONG_BUY') {
      s.buy_price = s.price * 0.995;
      s.sell_price = s.price + Math.max(atr * 2.5, s.price * 0.06);
      s.stop_loss = s.price - Math.max(atr * 1.5, s.price * 0.03);
    } else if (s.scan_signal === 'BUY') {
      s.buy_price = s.price * 0.985;
      s.sell_price = s.price + Math.max(atr * 2, s.price * 0.04);
      s.stop_loss = s.price - Math.max(atr * 1, s.price * 0.025);
    }
    
    // 主力净流入格式化
    if (s.main_net > 0) {
      s.main_net_wan = Math.round(s.main_net / 10000);
    }
    if (s.main_5d > 0) {
      s.main_5d_wan = Math.round(s.main_5d / 10000);
    }
  });
  
  stocks.sort((a, b) => b.scan_score - a.scan_score);
  return stocks;
}

// 渲染扫描页面
function renderScan() {
  const marketOpen = isMarketOpen();
  const mode = scanMode || 'flow';

  let html = '';

  if (mode === 'flow') {
    // --- 资金流扫描（原全市场扫描）---
    html += `
      <div class="scan-header ${marketOpen ? 'open' : 'closed'}">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <div>
            <div style="font-size:18px;font-weight:700;">
              <i class="fas fa-satellite-dish"></i> 全市场扫描
            </div>
            <div style="font-size:12px;opacity:0.8;margin-top:2px;">
              ${marketOpen ? '🔴 交易中 · 实时扫描' : '⚪ 已收盘 · 最后数据'}
              ${lastScanTime ? ' | 最后扫描: ' + lastScanTime : ''}
            </div>
          </div>
          <button id="scan-btn" class="scan-btn" onclick="scanMarket()">
            <i class="fas fa-redo"></i> 立即扫描
          </button>
        </div>
        <div style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:11px;opacity:0.85;">
          <span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:${marketOpen ? '#4ade80' : '#9ca3af'};animation:${marketOpen ? 'pulse' : 'none'} 2s infinite;"></span>
          ${marketOpen ? `自动扫描已开启 (每30秒) · <span style="cursor:pointer;text-decoration:underline;" onclick="toggleAutoScan()">${autoScanEnabled ? '关闭' : '开启'}</span>` : '非交易时间，可手动扫描'}
        </div>
      </div>
    `;
  } else if (mode === 'macd') {
    // --- MACD 金叉 + 主力净流入 扫描 ---
    html += `
      <div class="scan-header ${marketOpen ? 'open' : 'closed'}">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <div>
            <div style="font-size:18px;font-weight:700;">
              <i class="fas fa-wave-square"></i> MACD金叉 + 主力净流入
            </div>
            <div style="font-size:12px;opacity:0.8;margin-top:2px;">
              ${marketOpen ? '🔴 交易中 · 实时扫描' : '⚪ 已收盘 · 最后数据'}
              ${lastMacdTime ? ' | 最后扫描: ' + lastMacdTime : ''}
            </div>
          </div>
          <button id="macd-scan-btn" class="scan-btn" onclick="scanMacd()">
            <i class="fas fa-redo"></i> 立即扫描
          </button>
        </div>
        <div style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:11px;opacity:0.85;">
          <span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:${marketOpen ? '#4ade80' : '#9ca3af'};animation:${marketOpen ? 'pulse' : 'none'} 2s infinite;"></span>
          ${marketOpen ? `自动刷新已开启 (每60秒) · <span style="cursor:pointer;text-decoration:underline;" onclick="toggleMacdAutoScan()">${macdAutoScanEnabled ? '关闭' : '开启'}</span>` : '非交易时间，可手动扫描'}
        </div>
      </div>
    `;
  } else if (mode === 'tailend') {
    // --- 尾盘选股（8步筛选）---
    html += `
      <div class="scan-header ${isTailendWindow() ? 'open' : 'closed'}">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <div>
            <div style="font-size:18px;font-weight:700;">
              <i class="fas fa-sun"></i> 尾盘选股（8步筛选）
            </div>
            <div style="font-size:12px;opacity:0.8;margin-top:2px;">
              ${isTailendWindow() ? '🌇 尾盘时段 · 实时扫描' : '⚪ 非尾盘时段 · 可手动扫描'}
              ${lastTailendTime ? ' | 最后扫描: ' + lastTailendTime : ''}
            </div>
          </div>
          <button id="tailend-scan-btn" class="scan-btn" onclick="scanTailend()">
            <i class="fas fa-redo"></i> 立即扫描
          </button>
        </div>
        <div style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:11px;opacity:0.85;">
          <span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:${isTailendWindow() ? '#4ade80' : '#9ca3af'};animation:${isTailendWindow() ? 'pulse' : 'none'} 2s infinite;"></span>
          ${isTailendWindow() ? `尾盘自动扫描已开启 (每60秒) · <span style="cursor:pointer;text-decoration:underline;" onclick="toggleTailendAutoScan()">${tailendAutoScanEnabled ? '关闭' : '开启'}</span>` : '当前非尾盘时段(14:30-15:00)，可手动扫描'}
        </div>
      </div>
    `;
  }

  // 模式切换分段控件
  html += `
    <div class="scan-mode-toggle">
      <button class="seg-btn ${mode === 'flow' ? 'active' : ''}" onclick="setScanMode('flow')"><i class="fas fa-coins"></i> 资金流扫描</button>
      <button class="seg-btn ${mode === 'macd' ? 'active' : ''}" onclick="setScanMode('macd')"><i class="fas fa-wave-square"></i> MACD金叉+净流入</button>
      <button class="seg-btn ${mode === 'tailend' ? 'active' : ''}" onclick="setScanMode('tailend')"><i class="fas fa-sun"></i> 尾盘选股</button>
    </div>
  `;

  if (mode === 'flow') {
    html += `<div id="scan-results">${scanResults.length > 0 ? renderScanResultsHTML() : '<div class="scan-placeholder"><i class="fas fa-radar"></i><div>点击上方按钮开始扫描</div><div style="font-size:12px;margin-top:6px;">将实时扫描全A股资金流数据</div></div>'}</div>`;
  } else if (mode === 'macd') {
    html += `<div id="macd-results">${macdResults.length > 0 ? renderMacdResultsHTML() : '<div class="scan-placeholder"><i class="fas fa-wave-square"></i><div>点击上方按钮开始MACD金叉扫描</div><div style="font-size:12px;margin-top:6px;">实时计算全A股「金叉 + 主力净流入」</div></div>'}</div>`;
  } else {
    html += `<div id="tailend-results">${tailendResults.length > 0 ? renderTailendResultsHTML() : '<div class="scan-placeholder"><i class="fas fa-sun"></i><div>点击上方按钮开始尾盘选股</div><div style="font-size:12px;margin-top:6px;">8步筛选：涨幅3-5%·换手≥5%·小盘股·强于大盘·量比>1·均线多头·资金活跃·尾盘新高</div></div>'}</div>`;
  }

  document.getElementById('page-scan').innerHTML = html;

  // 首次进入自动扫描（各自模式）
  if (mode === 'flow') {
    if (scanResults.length === 0 && !scanLoading) scanMarket();
  } else if (mode === 'macd') {
    if (macdResults.length === 0 && !macdLoading) scanMacd();
  } else {
    if (tailendResults.length === 0 && !tailendLoading) scanTailend();
  }
}

function renderScanResults() {
  const el = document.getElementById('scan-results');
  if (!el) return;
  if (scanResults.length === 0) {
    el.innerHTML = '<div class="scan-placeholder"><div>暂无扫描结果</div></div>';
    return;
  }
  el.innerHTML = renderScanResultsHTML();
}

function renderScanResultsHTML() {
  const sigConfig = {
    'STRONG_BUY': {cn: '强烈买入', color: '#e74c3c', bg: '#fef2f2'},
    'BUY': {cn: '买入', color: '#e67e22', bg: '#fff7ed'},
    'WATCH': {cn: '关注', color: '#f39c12', bg: '#fffbeb'},
    'HOLD': {cn: '持有', color: '#95a5a6', bg: '#f3f4f6'},
  };
  
  const buyCount = scanResults.filter(s => s.scan_signal === 'STRONG_BUY' || s.scan_signal === 'BUY').length;
  
  let html = `
    <div class="card" style="margin-top:10px;">
      <div class="card-title">
        <i class="fas fa-trophy" style="color:var(--primary);"></i> 扫描结果 TOP${scanResults.length}
        <span style="margin-left:auto;font-size:12px;color:var(--text-light);">${buyCount}只买入信号</span>
      </div>
    </div>
  `;
  
  scanResults.forEach((s, idx) => {
    const sig = sigConfig[s.scan_signal] || sigConfig['HOLD'];
    const hasTrade = s.buy_price != null;
    
    html += `
      <div class="scan-card ${s.scan_signal === 'STRONG_BUY' ? 'strong' : s.scan_signal === 'BUY' ? 'buy' : ''}" onclick="openScanStockDetail('${s.code}','${s.name}',${s.price},${s.chg},${s.high},${s.low},${s.scan_score})">
        <div class="scan-card-header">
          <div style="display:flex;align-items:center;gap:8px;">
            <div style="width:24px;height:24px;border-radius:50%;background:${idx < 3 ? 'var(--primary)' : 'var(--border)'};color:white;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;">${idx + 1}</div>
            <div>
              <div style="font-weight:600;font-size:14px;">${s.name}</div>
              <div style="font-size:11px;color:var(--text-light);">${s.code}</div>
            </div>
          </div>
          <span class="stock-signal" style="background:${sig.bg};color:${sig.color};">${sig.cn}</span>
        </div>
        <div class="scan-card-body">
          <div class="scan-metric">
            <div style="font-size:15px;font-weight:700;color:${s.chg >= 0 ? 'var(--red)' : 'var(--green)'};">¥${s.price.toFixed(2)}</div>
            <div style="font-size:10px;color:${s.chg >= 0 ? 'var(--red)' : 'var(--green)'};">${s.chg >= 0 ? '+' : ''}${s.chg.toFixed(2)}%</div>
          </div>
          <div class="scan-metric">
            <div style="font-size:13px;font-weight:600;">${s.main_net_wan ? s.main_net_wan + '万' : '-'}</div>
            <div style="font-size:10px;color:var(--text-light);">主力净流入</div>
          </div>
          <div class="scan-metric">
            <div style="font-size:13px;font-weight:600;">${s.main_days > 0 ? s.main_days + '天' : '-'}</div>
            <div style="font-size:10px;color:var(--text-light);">连续流入</div>
          </div>
          <div class="scan-metric">
            <div style="font-size:18px;font-weight:700;color:${sig.color};">${s.scan_score}</div>
            <div style="font-size:10px;color:var(--text-light);">评分</div>
          </div>
        </div>
        ${hasTrade ? `
        <div class="scan-trade-row">
          <span>买入: <strong class="blue">¥${s.buy_price.toFixed(2)}</strong></span>
          <span>卖出: <strong class="red">¥${s.sell_price.toFixed(2)}</strong></span>
          <span>止损: <strong class="green">¥${s.stop_loss.toFixed(2)}</strong></span>
        </div>
        ` : ''}
      </div>
    `;
  });
  
  html += `
    <div class="disclaimer-text" style="margin-top:12px;">
      <strong>说明</strong> 扫描结果来自全A股实时资金流数据，按5因子简化模型评分排序。非股票池内股票点击后可查看K线图。数据仅供参考，不构成投资建议。
    </div>
  `;
  
  return html;
}

// 扫描结果的股票详情 (支持非股票池股票)
function openScanStockDetail(code, name, price, chg, high, low, score) {
  // 尝试从 allStocks 找，找不到就构建临时对象
  let stock = allStocks.find(s => s.code === code);
  if (!stock) {
    stock = {
      code: code, name: name, price: price, change_percent: chg,
      high: high, low: low, open: 0, prev_close: price - (price * chg / 100),
      change_amount: price * chg / 100, turnover_rate: 0, pe_ratio: 0,
      pb_ratio: 0, market_cap: 0, composite_score: score,
      main_net_inflow: 0, main_5d_inflow: 0, main_in_days: 0,
      capital_score: 0, comp_score: 0, major_force_sig: 0,
      institution_sig: 0, margin_in_days: 0, signal_count: 0,
    };
    // 若来自 MACD 扫描结果，附加 MACD 状态与完整资金流
    const macd = macdResults.find(s => s.code === code);
    if (macd) {
      stock.macdState = macd.macdState;
      stock.macd = macd.macd;
      stock.main_net_inflow = macd.main_net || 0;
      stock.main_5d_inflow = macd.main_5d || 0;
      stock.main_in_days = macd.main_days || 0;
    }
    // 临时加入 allStocks 以便 openStockDetail 能找到
    allStocks.push(stock);
  }
  openStockDetail(code);
}

// 自动扫描控制
function toggleAutoScan() {
  autoScanEnabled = !autoScanEnabled;
  if (autoScanEnabled) {
    startAutoScan();
    showToast('自动扫描已开启 (30秒)');
  } else {
    stopAutoScan();
    showToast('自动扫描已关闭');
  }
  renderScan();
}

function startAutoScan() {
  stopAutoScan();
  if (!isMarketOpen()) return;
  // 根据当前模式选择扫描函数与刷新间隔
  const useFlow = scanMode === 'flow' && autoScanEnabled;
  const useMacd = scanMode === 'macd' && macdAutoScanEnabled;
  const useTailend = scanMode === 'tailend' && tailendAutoScanEnabled && isTailendWindow();
  if (!useFlow && !useMacd && !useTailend) return;
  const period = (useMacd || useTailend) ? MACD_AUTOSCAN_MS : 30000;
  autoScanTimer = setInterval(() => {
    if (!isMarketOpen()) {
      stopAutoScan();
      renderScan();
      return;
    }
    if (scanMode === 'macd') scanMacd();
    else if (scanMode === 'tailend') { if (isTailendWindow()) scanTailend(); }
    else scanMarket();
  }, period);
}

// 尾盘模式自动扫描开关（仅尾盘时段生效）
function toggleTailendAutoScan() {
  tailendAutoScanEnabled = !tailendAutoScanEnabled;
  if (tailendAutoScanEnabled) {
    startAutoScan();
    showToast('尾盘自动扫描已开启 (尾盘时段每60秒)');
  } else {
    stopAutoScan();
    showToast('尾盘自动扫描已关闭');
  }
  renderScan();
}

// MACD 模式自动刷新开关
function toggleMacdAutoScan() {
  macdAutoScanEnabled = !macdAutoScanEnabled;
  if (macdAutoScanEnabled) {
    startAutoScan();
    showToast('MACD自动刷新已开启 (每60秒)');
  } else {
    stopAutoScan();
    showToast('MACD自动刷新已关闭');
  }
  renderScan();
}

// ===== MACD 金叉信号提醒 =====
// 触发提醒：浏览器通知(授权时) + 应用内 Toast + 振动
function fireMacdAlerts(list) {
  if (!list || !list.length) return;
  const names = list.slice(0, 3).map(s => s.name).join('、');
  showToast(`🔔 新金叉 ${list.length} 只：${names}${list.length > 3 ? ' 等' : ''} · 点详情可复制涨乐条件单`);
  if (navigator.vibrate) { try { navigator.vibrate([200, 100, 200]); } catch (e) {} }
  if ('Notification' in window && Notification.permission === 'granted') {
    list.slice(0, 5).forEach(s => {
      const st = s.macdState;
      const n = new Notification('MACD金叉 · ' + s.name, {
        body: `现价¥${s.price.toFixed(2)} · 挂买¥${(s.buy_price||0).toFixed(2)} 止损¥${(s.stop_loss||0).toFixed(2)} · ${st.above ? '零轴上' : '零轴下'}金叉`,
        tag: 'macd-' + s.code,
        renotify: true
      });
      n.onclick = () => {
        try { window.focus(); } catch (e) {}
        openScanStockDetail(s.code, s.name, s.price, s.chg, s.high, s.low, s.macd_score);
      };
      setTimeout(() => { try { n.close(); } catch (e) {} }, 8000);
    });
  }
}

// 开启/关闭金叉提醒（首次开启会请求浏览器通知权限）
function toggleMacdAlert() {
  if (!macdAlertEnabled) {
    if ('Notification' in window) {
      Notification.requestPermission().then(perm => {
        macdAlertEnabled = true;
        if (perm === 'granted') showToast('金叉提醒已开启（浏览器通知 + 应用内）');
        else if (perm === 'denied') showToast('通知被拒绝，已改用应用内提示');
        else showToast('金叉提醒已开启（应用内提示）');
        renderSettings();
      }).catch(() => {
        macdAlertEnabled = true;
        showToast('金叉提醒已开启（应用内提示）');
        renderSettings();
      });
    } else {
      macdAlertEnabled = true;
      showToast('金叉提醒已开启（应用内提示）');
      renderSettings();
    }
  } else {
    macdAlertEnabled = false;
    showToast('金叉提醒已关闭');
    renderSettings();
  }
}

// 重置已知金叉集合（下次扫描重新建立基线，不再对当前已知金叉重复提醒）
function resetMacdKnown() {
  macdKnownGolden = {};
  macdBaselineSet = false;
  saveMacdKnown();
  showToast('已知金叉已重置，下次扫描重新基线');
  renderSettings();
}

function stopAutoScan() {
  if (autoScanTimer) {
    clearInterval(autoScanTimer);
    autoScanTimer = null;
  }
}

// ===== MACD 金叉 + 主力净流入 扫描 =====
// 单只股票: 拉取日K → 计算 MACD → 返回带状态的股票对象（金叉/死叉的归类在 scanMacd 完成）
async function fetchMacdForStock(s) {
  const secid = s.code.startsWith('sh') ? '1.' + s.code.substring(2) : '0.' + s.code.substring(2);
  const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${secid}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58&klt=101&fqt=1&end=20500101&lmt=${MACD_KLINE_LMT}`;
  try {
    const data = await fetch(url).then(r => r.json());
    if (!data || !data.data || !data.data.klines || data.data.klines.length < 35) return null;
    const closes = data.data.klines.map(line => parseFloat(line.split(',')[2]));
    s.macdState = analyzeMacd(closes);
    s.macd = calcMacd(closes);
    s.main_net_wan = Math.round(s.main_net / 10000);
    return s;
  } catch (e) {
    return null; // 单只失败不阻断整体
  }
}

// 候选股评分: 净流入强度 + 金叉新鲜度 + MACD柱强度，并分层排序
function computeScanMacdScores(stocks) {
  if (!stocks.length) return stocks;
  const nets = stocks.map(s => s.main_net);
  const freshDays = stocks.map(s => s.macdState.daysSinceGolden == null ? 99 : s.macdState.daysSinceGolden);
  const bars = stocks.map(s => Math.abs(s.macdState.bar));
  const nNet = minMax(nets);
  const nFresh = minMax(freshDays.map(d => 99 - d)); // 越新鲜越高
  const nBar = minMax(bars);

  stocks.forEach((s, i) => {
    s.macd_score = Math.round(nNet[i] * 0.40 + nFresh[i] * 0.30 + nBar[i] * 0.30);
    // 交易价格
    const atr = s.high - s.low > 0 ? s.high - s.low : s.price * 0.03;
    s.buy_price = s.price * 0.995;
    s.sell_price = s.price + Math.max(atr * 2.5, s.price * 0.06);
    s.stop_loss = s.price - Math.max(atr * 1.5, s.price * 0.03);
  });

  // 排序: 零轴上方优先 → 新鲜金叉优先 → 评分降序
  stocks.sort((a, b) => {
    if (a.macdState.above !== b.macdState.above) return a.macdState.above ? -1 : 1;
    if (a.macdState.fresh !== b.macdState.fresh) return a.macdState.fresh ? -1 : 1;
    return b.macd_score - a.macd_score;
  });
  return stocks;
}

async function scanMacd() {
  if (macdLoading) return;
  macdLoading = true;

  const btn = document.getElementById('macd-scan-btn');
  if (btn) btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> 扫描中...';

  try {
    // 1) 取全市场主力净流入 TOP N 候选
    const fs = 'm:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23,m:0+t:81+s:2048';
    const fields = 'f2,f3,f4,f5,f6,f8,f9,f12,f13,f14,f15,f16,f17,f18,f20,f23,f62,f164,f184';
    const base = 'https://push2his.eastmoney.com/api/qt/clist/get';
    const res = await fetch(`${base}?fid=f62&poles=1&pz=${MACD_CANDIDATES}&pn=1&np=1&fltt=2&invt=2&fs=${fs}&fields=${fields}`)
      .then(r => r.json()).catch(() => null);

    if (!res || !res.data || !res.data.diff) {
      showToast('暂无实时数据（非交易时间或数据未更新）');
      macdResults = [];
      macdDeadResults = [];
      renderMacdResults();
      return;
    }

    const stockMap = {};
    res.data.diff.forEach(item => {
      if (!item.f12) return;
      const prefix = item.f13 === 1 ? 'sh' : 'sz';
      const code = prefix + item.f12;
      stockMap[code] = {
        code: code,
        name: item.f14 || '',
        price: item.f2 || 0,
        chg: item.f3 || 0,
        change: item.f4 || 0,
        volume: item.f5 || 0,
        amount: item.f6 || 0,
        turnover: item.f8 || 0,
        pe: item.f9 || 0,
        high: item.f15 || 0,
        low: item.f16 || 0,
        open: item.f17 || 0,
        prev_close: item.f18 || 0,
        mktcap: item.f20 ? Math.round(item.f20 / 100000000 * 100) / 100 : 0,
        pb: item.f23 || 0,
        main_net: item.f62 || 0,
        main_5d: item.f164 || 0,
        main_days: item.f184 || 0,
      };
    });

    let stocks = Object.values(stockMap).filter(s =>
      s.price > 0 && s.price !== '-' && typeof s.price === 'number' &&
      !String(s.name).startsWith('退') && !String(s.name).startsWith('ST') && !String(s.name).startsWith('*ST')
    );

    if (stocks.length === 0) {
      showToast('暂无实时数据（非交易时间或数据未更新）');
      macdResults = [];
      macdDeadResults = [];
      renderMacdResults();
      return;
    }

    // 2) 逐批拉取日K并计算 MACD (分批并发，降低限流风险)
    const qualified = [];
    const BATCH = 8;
    for (let i = 0; i < stocks.length; i += BATCH) {
      const batch = stocks.slice(i, i + BATCH);
      const results = await Promise.all(batch.map(s => fetchMacdForStock(s)));
      results.forEach(r => { if (r) qualified.push(r); });
    }

    if (qualified.length === 0) {
      showToast('当前无「金叉 + 主力净流入」标的（显示上次缓存）');
      renderMacdResults();   // 保留本地缓存兜底，不覆盖
      return;
    }

    // 3) 分类: 金叉(且净流入>0) vs 死叉(净流入>0 但 MACD 走弱→背离预警)
    const golden = qualified.filter(s => s.macdState.inGolden && s.main_net > 0);
    const dead = qualified.filter(s => s.main_net > 0 && !s.macdState.inGolden);
    macdResults = computeScanMacdScores(golden);
    macdDeadResults = dead.sort((a, b) => b.main_net - a.main_net);

    // 金叉信号提醒：检测「新出现的金叉」（首次仅建基线不提醒）
    if (macdAlertEnabled && macdBaselineSet) {
      const newGolden = macdResults.filter(s => !macdKnownGolden[s.code]);
      if (newGolden.length) fireMacdAlerts(newGolden);
    }
    macdResults.forEach(s => { macdKnownGolden[s.code] = true; });
    macdBaselineSet = true;
    saveMacdKnown();

    lastMacdTime = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

    const aboveCount = macdResults.filter(s => s.macdState.above).length;
    showToast(`金叉扫描完成: ${macdResults.length}只金叉 (零轴上${aboveCount}/零轴下${macdResults.length - aboveCount})${macdDeadResults.length ? ` · ${macdDeadResults.length}只背离预警` : ''}`);

  } catch (err) {
    showToast('MACD扫描失败: ' + (err.message || '网络错误'));
  } finally {
    macdLoading = false;
    macdHomeAttempted = true;
    if (btn) btn.innerHTML = '<i class="fas fa-redo"></i> 立即扫描';
    renderMacdResults();
    refreshHomeMacdWidget();
    lastMacdScanTs = Date.now();
    persistScanCache();
    // 若「信号」页正打开，同步刷新顶部 MACD 统一信号流
    const sigPage = document.getElementById('page-signals');
    if (sigPage && sigPage.classList.contains('active')) renderSignals();
  }
}

// ===== 尾盘选股模式 (tailend) =====
// 尾盘时段判断: 14:30-15:00 且非周末
function isTailendWindow() {
  const now = new Date();
  const day = now.getDay();
  if (day === 0 || day === 6) return false;
  const t = now.getHours() * 60 + now.getMinutes();
  return t >= 870 && t <= 900;
}

// 取上证指数涨幅（用于"强于大盘"对比）
async function fetchIndexChange() {
  try {
    const data = await fetch('https://push2his.eastmoney.com/api/qt/stock/get?secid=1.000001&fields=f2,f3').then(r => r.json());
    return data && data.data ? (data.data.f3 || 0) : 0;
  } catch (e) { return 0; }
}

// 计算 MA5/MA10/MA20 及多头排列
function analyzeMa(closes) {
  if (!closes || closes.length < 20) return null;
  const ma = (arr, n) => arr.reduce((a, b) => a + b, 0) / n;
  const ma5 = ma(closes.slice(-5), 5);
  const ma10 = ma(closes.slice(-10), 10);
  const ma20 = ma(closes.slice(-20), 20);
  return { ma5, ma10, ma20, bullish: ma5 > ma10 && ma10 > ma20 };
}

// 单只股票: 拉日K → 判断均线多头
async function fetchTailendForStock(s) {
  const secid = s.code.startsWith('sh') ? '1.' + s.code.substring(2) : '0.' + s.code.substring(2);
  const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${secid}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58&klt=101&fqt=1&end=20500101&lmt=${TAILEND_KLINE_LMT}`;
  try {
    const data = await fetch(url).then(r => r.json());
    if (!data || !data.data || !data.data.klines || data.data.klines.length < 20) return null;
    const closes = data.data.klines.map(line => parseFloat(line.split(',')[2]));
    s.maState = analyzeMa(closes);
    return s;
  } catch (e) { return null; }
}

// 尾盘评分: 量比/换手/涨幅/资金/新高 综合，并生成买卖点（尾盘短线策略）
function computeTailendScores(stocks) {
  if (!stocks.length) return stocks;
  const nVol = minMax(stocks.map(s => s.vol_ratio || 0));
  const nTurn = minMax(stocks.map(s => s.turnover || 0));
  const nChg = minMax(stocks.map(s => s.chg || 0));
  const nNet = minMax(stocks.map(s => s.main_5d || 0));
  stocks.forEach((s, i) => {
    let sc = nVol[i] * 0.30 + nTurn[i] * 0.25 + nChg[i] * 0.20 + nNet[i] * 0.15;
    if (s.new_high) sc += 10;
    s.tailend_score = Math.round(Math.min(sc, 100));
    s.buy_price = Math.round(s.price * 100) / 100;
    s.sell_price = Math.round(s.price * 1.04 * 100) / 100;   // +4% 止盈
    s.stop_loss = Math.round(s.price * 0.97 * 100) / 100;    // -3% 止损
    s.scan_signal = 'BUY'; // 复用交易计划/条件单
  });
  stocks.sort((a, b) => b.tailend_score - a.tailend_score);
  return stocks;
}

// 尾盘选股主流程（8步筛选）
async function scanTailend() {
  if (tailendLoading) return;
  tailendLoading = true;
  const btn = document.getElementById('tailend-scan-btn');
  if (btn) btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> 扫描中...';
  try {
    // 1) 取全市场排行榜（按涨幅排序），fields 含 f10量比/f21流通市值
    const fs = 'm:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23,m:0+t:81+s:2048';
    const fields = 'f2,f3,f4,f5,f6,f8,f10,f12,f13,f14,f15,f16,f20,f21,f23,f62,f164,f184';
    const base = 'https://push2his.eastmoney.com/api/qt/clist/get';
    const data = await fetch(`${base}?fid=f3&poles=1&pz=300&pn=1&np=1&fltt=2&invt=2&fs=${fs}&fields=${fields}`).then(r => r.json()).catch(() => null);
    if (!data || !data.data || !data.data.diff) { showToast('尾盘扫描失败：未获取到数据'); return; }
    // 大盘涨幅（第4步）
    const indexChg = await fetchIndexChange();
    // 2) 构建对象并按 1,2,3,5,7,8 过滤
    let stocks = data.data.diff.map(item => {
      const prefix = item.f13 === 1 ? 'sh' : 'sz';
      const price = item.f2 || 0;
      const high = item.f15 || 0;
      const newHigh = high > 0 && price >= high * 0.99 && (high - price) / price <= 0.01;
      return {
        code: prefix + item.f12, name: item.f14 || '',
        price, chg: item.f3 || 0, change: item.f4 || 0,
        volume: item.f5 || 0, amount: item.f6 || 0,
        turnover: item.f8 || 0, vol_ratio: item.f10 || 0,
        high, low: item.f16 || 0,
        mktcap: item.f20 ? Math.round(item.f20 / 1e8 * 100) / 100 : 0,
        float_mktcap: item.f21 ? Math.round(item.f21 / 1e8 * 100) / 100 : 0,
        main_5d: item.f164 || 0, main_5d_wan: Math.round((item.f164 || 0) / 10000),
        new_high: newHigh,
      };
    });
    stocks = stocks.filter(s =>
      s.price > 0 &&
      s.chg >= 3 && s.chg <= 5 &&                       // 步骤1 涨幅3-5%
      s.turnover >= 5 &&                                // 步骤2 换手≥5%
      s.float_mktcap > 0 && s.float_mktcap < 50 &&      // 步骤3 流通市值<50亿
      s.vol_ratio > 1 &&                                // 步骤5 量比>1
      s.main_5d > 0 &&                                  // 步骤7 近5日资金活跃
      s.new_high                                        // 步骤8 尾盘新高+无长上影
    );
    stocks = stocks.filter(s => s.chg > indexChg);      // 步骤4 强于大盘
    if (!stocks.length) {
      showToast(`尾盘扫描：无符合8步条件的标的（大盘涨幅${indexChg.toFixed(2)}%）`);
      tailendResults = [];
      renderTailendResults();
      return;
    }
    // 步骤6 均线多头（对入围股逐只拉日K，限前30只，批处理8/批）
    const batch = 8;
    const candidates = stocks.slice(0, 30);
    const withMa = [];
    for (let i = 0; i < candidates.length; i += batch) {
      const chunk = candidates.slice(i, i + batch);
      const res = await Promise.all(chunk.map(s => fetchTailendForStock(s)));
      res.forEach(s => { if (s && s.maState && s.maState.bullish) withMa.push(s); });
    }
    if (!withMa.length) { showToast('尾盘扫描：无均线多头排列标的'); tailendResults = []; renderTailendResults(); return; }
    tailendResults = computeTailendScores(withMa).slice(0, 20);
    lastTailendTime = new Date().toLocaleTimeString('zh-CN', {hour:'2-digit', minute:'2-digit', second:'2-digit'});
    showToast(`尾盘扫描完成: ${tailendResults.length}只（大盘涨幅${indexChg.toFixed(2)}%）`);
  } catch (err) {
    showToast('尾盘扫描失败: ' + (err.message || '网络错误'));
  } finally {
    tailendLoading = false;
    tailendHomeAttempted = true;
    if (btn) btn.innerHTML = '<i class="fas fa-redo"></i> 立即扫描';
    renderTailendResults();
    refreshHomeTailendWidget();
    persistScanCache();
    const sigPage = document.getElementById('page-signals');
    if (sigPage && sigPage.classList.contains('active')) renderSignals();
  }
}

// 渲染尾盘结果
function renderTailendResults() {
  const el = document.getElementById('tailend-results');
  if (!el) return;
  if (!tailendResults.length) { el.innerHTML = '<div class="scan-placeholder"><div>暂无尾盘选股结果</div></div>'; return; }
  el.innerHTML = renderTailendResultsHTML();
}

function renderTailendResultsHTML() {
  let html = `
    <div class="card" style="margin-top:10px;">
      <div class="card-title"><i class="fas fa-sun" style="color:var(--orange);"></i> 尾盘选股 TOP${tailendResults.length}</div>
      <div style="font-size:11px;color:var(--text-light);padding:0 4px 4px;">8步筛选：涨幅3-5%·换手≥5%·流通市值<50亿·强于大盘·量比>1·均线多头·近5日资金·尾盘新高</div>
    </div>`;
  tailendResults.forEach((s, idx) => {
    html += `
      <div class="scan-card" onclick="openScanStockDetail('${s.code}','${s.name}',${s.price},${s.chg},${s.high},${s.low},${s.tailend_score})">
        <div class="scan-card-header">
          <div style="display:flex;align-items:center;gap:8px;">
            <div style="width:24px;height:24px;border-radius:50%;background:${idx < 3 ? 'var(--orange)' : 'var(--border)'};color:white;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;">${idx + 1}</div>
            <div>
              <div style="font-weight:600;font-size:14px;">${s.name}</div>
              <div style="font-size:11px;color:var(--text-light);">${s.code}</div>
            </div>
          </div>
          <span class="stock-signal" style="background:#fff7ed;color:#e67e22;">尾盘</span>
        </div>
        <div class="scan-card-body">
          <div class="scan-metric"><div style="font-size:15px;font-weight:700;color:${s.chg >= 0 ? 'var(--red)' : 'var(--green)'};">¥${s.price.toFixed(2)}</div><div style="font-size:10px;color:${s.chg >= 0 ? 'var(--red)' : 'var(--green)'};">${s.chg >= 0 ? '+' : ''}${s.chg.toFixed(2)}%</div></div>
          <div class="scan-metric"><div style="font-size:13px;font-weight:600;">${s.turnover.toFixed(1)}%</div><div style="font-size:10px;color:var(--text-light);">换手</div></div>
          <div class="scan-metric"><div style="font-size:13px;font-weight:600;">${s.vol_ratio.toFixed(1)}</div><div style="font-size:10px;color:var(--text-light);">量比</div></div>
          <div class="scan-metric"><div style="font-size:13px;font-weight:600;">${s.float_mktcap}亿</div><div style="font-size:10px;color:var(--text-light);">流通市值</div></div>
          <div class="scan-metric"><div style="font-size:18px;font-weight:700;color:var(--orange);">${s.tailend_score}</div><div style="font-size:10px;color:var(--text-light);">评分</div></div>
        </div>
        <div class="scan-trade-row">
          <span>买入: <strong class="blue">¥${s.buy_price.toFixed(2)}</strong></span>
          <span>卖出: <strong class="red">¥${s.sell_price.toFixed(2)}</strong></span>
          <span>止损: <strong class="green">¥${s.stop_loss.toFixed(2)}</strong></span>
          <span style="margin-left:auto;font-size:11px;color:var(--text-light);">MA多头</span>
        </div>
      </div>`;
  });
  html += `<div class="disclaimer-text" style="margin-top:12px;"><strong>说明</strong> 尾盘选股为短线次日冲高策略，8步条件筛选，含均线多头判断。数据仅供参考，不构成投资建议。</div>`;
  return html;
}

// 缓存序列化（尾盘）
function slimTailend(s) {
  return {
    code: s.code, name: s.name, price: s.price, chg: s.chg, turnover: s.turnover,
    vol_ratio: s.vol_ratio, float_mktcap: s.float_mktcap, main_5d: s.main_5d, main_5d_wan: s.main_5d_wan,
    tailend_score: s.tailend_score, buy_price: s.buy_price, sell_price: s.sell_price, stop_loss: s.stop_loss,
    maState: s.maState, new_high: s.new_high
  };
}

// 首页尾盘卡片
function refreshHomeTailendWidget() {
  const el = document.getElementById('home-tailend-signals');
  if (el) el.innerHTML = renderHomeTailendSignals();
}

function renderHomeTailendSignals() {
  if (tailendLoading) {
    return `<div class="card"><div class="card-title"><i class="fas fa-sun" style="color:var(--orange);"></i> 尾盘选股信号</div><div style="text-align:center;padding:18px 0;color:var(--text-light);font-size:13px;"><i class="fas fa-spinner fa-spin"></i> 正在扫描尾盘...</div></div>`;
  }
  if (!tailendResults.length) {
    return `<div class="card"><div class="card-title"><i class="fas fa-sun" style="color:var(--orange);"></i> 尾盘选股信号</div><div style="text-align:center;padding:10px 0;"><div style="font-size:13px;color:var(--text-secondary);margin-bottom:10px;">暂无尾盘选股数据</div><button class="scan-btn" style="background:var(--orange);border:none;color:#fff;" onclick="scanTailend()"><i class="fas fa-radar"></i> 扫描尾盘选股</button></div></div>`;
  }
  const rows = tailendResults.slice(0, 5).map(s => `
    <div class="home-macd-row" onclick="openScanStockDetail('${s.code}','${s.name}',${s.price},${s.chg},${s.high},${s.low},${s.tailend_score})">
      <div style="flex:1;">
        <div style="font-weight:600;font-size:13px;">${s.name} <span style="font-size:11px;color:var(--text-light);">${s.code}</span></div>
        <div style="font-size:10px;color:var(--text-light);">换手${s.turnover.toFixed(1)}% · 量比${s.vol_ratio.toFixed(1)} · ${s.float_mktcap}亿 · MA多头</div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:14px;font-weight:700;color:${s.chg >= 0 ? 'var(--red)' : 'var(--green)'};">${s.chg >= 0 ? '+' : ''}${s.chg.toFixed(2)}%</div>
        <div style="font-size:10px;color:var(--orange);">评分 ${s.tailend_score}</div>
      </div>
    </div>`).join('');
  return `<div class="card"><div class="card-title"><i class="fas fa-sun" style="color:var(--orange);"></i> 尾盘选股信号 <span style="margin-left:auto;font-size:11px;color:var(--text-light);">TOP${tailendResults.length}</span></div>${rows}</div>`;
}

// 信号页尾盘信号流
function renderTailendSignalSection() {
  if (!tailendResults.length) return '';
  const list = tailendResults.slice(0, 5).map(s => `
    <div class="home-macd-row" onclick="openScanStockDetail('${s.code}','${s.name}',${s.price},${s.chg},${s.high},${s.low},${s.tailend_score})">
      <div style="flex:1;">
        <div style="font-weight:600;font-size:13px;">${s.name}</div>
        <div style="font-size:10px;color:var(--text-light);">换手${s.turnover.toFixed(1)}% · 量比${s.vol_ratio.toFixed(1)} · ${s.float_mktcap}亿</div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:13px;font-weight:700;color:${s.chg >= 0 ? 'var(--red)' : 'var(--green)'};">${s.chg >= 0 ? '+' : ''}${s.chg.toFixed(2)}%</div>
      </div>
    </div>`).join('');
  return `<div class="card" style="border:1px solid var(--orange);"><div class="card-title" style="color:var(--orange);"><i class="fas fa-sun"></i> 尾盘选股信号</div>${list}</div>`;
}

function setScanMode(mode) {
  scanMode = mode;
  renderScan();
  if (isMarketOpen()) startAutoScan(); // 切换模式时按新模式重启自动刷新
}

function renderMacdResults() {
  const el = document.getElementById('macd-results');
  if (!el) return;
  if (macdResults.length === 0) {
    el.innerHTML = '<div class="scan-placeholder"><div>暂无扫描结果</div></div>';
    return;
  }
  el.innerHTML = renderMacdResultsHTML();
}

function renderMacdResultsHTML() {
  const aboveList = macdResults.filter(s => s.macdState.above);
  const belowList = macdResults.filter(s => !s.macdState.above);

  const card = (s, idx) => {
    const st = s.macdState;
    const barColor = st.bar >= 0 ? '#e74c3c' : '#27ae60';
    const zeroTag = st.above
      ? '<span class="macd-tag" style="background:#e8f5e9;color:#2e7d32;">零轴上</span>'
      : '<span class="macd-tag" style="background:#fff7ed;color:#e67e22;">零轴下</span>';
    const freshTag = st.fresh
      ? '<span class="macd-tag" style="background:#e3f2fd;color:#1565c0;">新鲜金叉</span>'
      : '<span class="macd-tag" style="background:#f3f4f6;color:#95a5a6;">金叉延续</span>';
    const daysTag = s.main_days > 0 ? `<span class="macd-tag" style="background:#f3f4f6;color:#6b7280;">连入${s.main_days}天</span>` : '';
    const priceColor = s.chg >= 0 ? 'var(--red)' : 'var(--green)';

    return `
      <div class="scan-card macd-card ${st.above ? 'above' : 'below'}" onclick="openScanStockDetail('${s.code}','${s.name}',${s.price},${s.chg},${s.high},${s.low},${s.macd_score})">
        <div class="scan-card-header">
          <div style="display:flex;align-items:center;gap:8px;">
            <div style="width:24px;height:24px;border-radius:50%;background:${st.above ? '#e74c3c' : 'var(--border)'};color:white;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;">${idx + 1}</div>
            <div>
              <div style="font-weight:600;font-size:14px;">${s.name}</div>
              <div style="font-size:11px;color:var(--text-light);">${s.code}</div>
            </div>
          </div>
          <span class="stock-signal" style="background:#e8f5e9;color:#2e7d32;">金叉</span>
        </div>
        <div class="scan-card-body">
          <div class="scan-metric">
            <div style="font-size:15px;font-weight:700;color:${priceColor};">¥${s.price.toFixed(2)}</div>
            <div style="font-size:10px;color:${priceColor};">${s.chg >= 0 ? '+' : ''}${s.chg.toFixed(2)}%</div>
          </div>
          <div class="scan-metric">
            <div style="font-size:13px;font-weight:600;color:#e74c3c;">${s.main_net_wan ? s.main_net_wan + '万' : '-'}</div>
            <div style="font-size:10px;color:var(--text-light);">主力净流入</div>
          </div>
          <div class="scan-metric">
            <div style="font-size:13px;font-weight:600;">${st.daysSinceGolden != null ? st.daysSinceGolden + '天' : '-'}</div>
            <div style="font-size:10px;color:var(--text-light);">金叉天数</div>
          </div>
          <div class="scan-metric">
            <div style="font-size:18px;font-weight:700;color:#2e7d32;">${s.macd_score}</div>
            <div style="font-size:10px;color:var(--text-light);">评分</div>
          </div>
        </div>
        <div class="macd-row">
          <span>DIF <strong style="color:#1565c0;">${st.dif.toFixed(2)}</strong></span>
          <span>DEA <strong style="color:#e67e22;">${st.dea.toFixed(2)}</strong></span>
          <span>MACD柱 <strong style="color:${barColor};">${st.bar >= 0 ? '+' : ''}${st.bar.toFixed(2)}</strong></span>
        </div>
        <div class="macd-tags">${zeroTag}${freshTag}${daysTag}</div>
        <div class="scan-trade-row">
          <span>买入: <strong class="blue">¥${s.buy_price.toFixed(2)}</strong></span>
          <span>卖出: <strong class="red">¥${s.sell_price.toFixed(2)}</strong></span>
          <span>止损: <strong class="green">¥${s.stop_loss.toFixed(2)}</strong></span>
        </div>
      </div>
    `;
  };

  let html = `
    <div class="card" style="margin-top:10px;">
      <div class="card-title">
        <i class="fas fa-trophy" style="color:var(--primary);"></i> 金叉 + 净流入 共 ${macdResults.length} 只
        <span style="margin-left:auto;font-size:12px;color:var(--text-light);">金叉 ${macdResults.length}${macdDeadResults.length ? ' · 死叉 ' + macdDeadResults.length : ''}</span>
      </div>
    </div>
  `;

  if (aboveList.length) {
    html += `<div class="card-title" style="margin:10px 4px 4px;"><i class="fas fa-arrow-up" style="color:#2e7d32;"></i> 第一梯队 · 零轴上方金叉（强势）</div>`;
    aboveList.forEach((s, i) => { html += card(s, i); });
  }
  if (belowList.length) {
    html += `<div class="card-title" style="margin:12px 4px 4px;"><i class="fas fa-seedling" style="color:#e67e22;"></i> 第二梯队 · 零轴下方金叉（初现反弹）</div>`;
    belowList.forEach((s, i) => { html += card(s, i); });
  }

  if (macdDeadResults.length) {
    html += `<div class="card-title" style="margin:12px 4px 4px;"><i class="fas fa-exclamation-triangle" style="color:#e74c3c;"></i> 背离预警 · 净流入为正但 MACD 死叉</div>`;
    macdDeadResults.slice(0, 6).forEach((s) => {
      const st = s.macdState;
      const priceColor = s.chg >= 0 ? 'var(--red)' : 'var(--green)';
      html += `
        <div class="scan-card macd-card below" style="opacity:0.82;" onclick="openScanStockDetail('${s.code}','${s.name}',${s.price},${s.chg},${s.high},${s.low},0)">
          <div class="scan-card-header">
            <div style="display:flex;align-items:center;gap:8px;">
              <div style="width:24px;height:24px;border-radius:50%;background:var(--border);color:#fff;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center;">!</div>
              <div>
                <div style="font-weight:600;font-size:14px;">${s.name}</div>
                <div style="font-size:11px;color:var(--text-light);">${s.code}</div>
              </div>
            </div>
            <span class="stock-signal" style="background:#fef2f2;color:#e74c3c;">死叉</span>
          </div>
          <div class="scan-card-body">
            <div class="scan-metric">
              <div style="font-size:15px;font-weight:700;color:${priceColor};">¥${s.price.toFixed(2)}</div>
              <div style="font-size:10px;color:${priceColor};">${s.chg >= 0 ? '+' : ''}${s.chg.toFixed(2)}%</div>
            </div>
            <div class="scan-metric">
              <div style="font-size:13px;font-weight:600;color:#e74c3c;">${s.main_net_wan ? s.main_net_wan + '万' : '-'}</div>
              <div style="font-size:10px;color:var(--text-light);">主力净流入</div>
            </div>
            <div class="scan-metric">
              <div style="font-size:13px;font-weight:600;">${st.dif.toFixed(2)}</div>
              <div style="font-size:10px;color:var(--text-light);">DIF</div>
            </div>
            <div class="scan-metric">
              <div style="font-size:13px;font-weight:600;">${st.dea.toFixed(2)}</div>
              <div style="font-size:10px;color:var(--text-light);">DEA</div>
            </div>
          </div>
          <div class="macd-tags"><span class="macd-tag" style="background:#fef2f2;color:#e74c3c;">资金流入但技术走弱</span></div>
        </div>
      `;
    });
  }

  html += `
    <div class="disclaimer-text" style="margin-top:12px;">
      <strong>说明</strong> 取全市场主力净流入 TOP${MACD_CANDIDATES} 候选，实时计算 MACD 并筛选「DIF 上穿 DEA（金叉）且主力净流入为正」的标的。零轴上方 = DIF &gt; 0（趋势更强）；新鲜金叉 = 金叉发生在 8 个交易日内。点击任意标的查看 K 线（含 MACD 副图）与交易计划。数据仅供参考，不构成投资建议。
    </div>
  `;

  return html;
}

// 刷新首页 MACD 信号卡片（若首页已渲染）
function refreshHomeMacdWidget() {
  const el = document.getElementById('home-macd-signals');
  if (el) el.innerHTML = renderHomeMacdSignals();
}

// 首页金叉卡片筛选: 'all' | 'above'(仅零轴上)
function setHomeMacdFilter(f) {
  homeMacdFilter = f;
  refreshHomeMacdWidget();
}

// 首页 MACD 金叉/死叉 信号卡片
function renderHomeMacdSignals() {
  const golden = macdResults.length;
  const dead = macdDeadResults.length;

  if (macdLoading) {
    return `
      <div class="card">
        <div class="card-title"><i class="fas fa-wave-square" style="color:#1565c0;"></i> MACD金叉信号</div>
        <div style="text-align:center;padding:18px 0;color:var(--text-light);font-size:13px;">
          <i class="fas fa-spinner fa-spin"></i> 正在扫描金叉...
        </div>
      </div>`;
  }

  if (golden === 0 && dead === 0) {
    return `
      <div class="card">
        <div class="card-title"><i class="fas fa-wave-square" style="color:#1565c0;"></i> MACD金叉信号</div>
        <div style="text-align:center;padding:10px 0;">
          <div style="font-size:13px;color:var(--text-secondary);margin-bottom:10px;">暂无金叉信号数据</div>
          <button class="scan-btn" style="background:var(--primary);border:none;color:#fff;" onclick="scanMacd()"><i class="fas fa-radar"></i> 扫描金叉信号</button>
        </div>
      </div>`;
  }

  const aboveCount = macdResults.filter(s => s.macdState.above).length;
  const displayList = homeMacdFilter === 'above' ? macdResults.filter(s => s.macdState.above) : macdResults;
  const tops = displayList.slice(0, 5);
  let html = `
    <div class="card macd-signal-card">
      <div class="card-title"><i class="fas fa-wave-square" style="color:#1565c0;"></i> MACD金叉信号
        <span style="margin-left:auto;display:flex;gap:6px;align-items:center;">
          <span class="macd-mini-badge golden">金叉 ${golden}</span>
          ${dead > 0 ? `<span class="macd-mini-badge dead">死叉 ${dead}</span>` : ''}
          <span style="cursor:pointer;text-decoration:underline;font-size:11px;color:var(--primary);" onclick="scanMacd()">刷新</span>
        </span>
      </div>
      <div class="macd-filter-row">
        <span class="macd-filter-pill ${homeMacdFilter === 'all' ? 'active' : ''}" onclick="setHomeMacdFilter('all')">全部 ${golden}</span>
        <span class="macd-filter-pill ${homeMacdFilter === 'above' ? 'active' : ''}" onclick="setHomeMacdFilter('above')">仅零轴上 ${aboveCount}</span>
      </div>
  `;

  if (tops.length === 0) {
    html += `<div style="text-align:center;padding:14px 0;font-size:12px;color:var(--text-light);">零轴上暂无金叉，可切回「全部」</div>`;
  }

  tops.forEach(s => {
    const st = s.macdState;
    const priceColor = s.chg >= 0 ? 'var(--red)' : 'var(--green)';
    html += `
      <div class="home-macd-row" onclick="openScanStockDetail('${s.code}','${s.name}',${s.price},${s.chg},${s.high},${s.low},${s.macd_score})">
        <div style="display:flex;align-items:center;gap:8px;flex:1;min-width:0;">
          <div style="width:7px;height:7px;border-radius:50%;flex-shrink:0;background:${st.above ? '#2e7d32' : '#e67e22'};"></div>
          <div style="min-width:0;">
            <div style="font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${s.name}</div>
            <div style="font-size:10px;color:var(--text-light);">${st.above ? '零轴上' : '零轴下'} · 金叉${st.daysSinceGolden != null ? st.daysSinceGolden + '天' : '-'} · 净流入${s.main_net_wan ? s.main_net_wan + '万' : '-'}</div>
          </div>
        </div>
        <div style="text-align:right;flex-shrink:0;margin-left:8px;">
          <div style="font-weight:700;font-size:14px;color:${priceColor};">¥${s.price.toFixed(2)}</div>
          <div style="font-size:10px;color:${priceColor};">${s.chg >= 0 ? '+' : ''}${s.chg.toFixed(2)}%</div>
        </div>
      </div>
    `;
  });

  html += `
    <div style="text-align:center;margin-top:8px;padding-top:8px;border-top:1px solid var(--border);">
      <span style="cursor:pointer;color:var(--primary);font-size:12px;font-weight:600;" onclick="setScanMode('macd');switchTab('scan');">查看全部 ${golden} 只金叉 →</span>
    </div>
  `;
  html += `</div>`;
  return html;
}

// --- Signals Page ---

// MACD 金叉/死叉 统一信号流（用于「信号」页顶部）
function renderMacdSignalSection() {
  const golden = macdResults.length;
  const dead = macdDeadResults.length;

  if (golden === 0 && dead === 0) {
    if (macdLoading) {
      return `<div class="card"><div class="card-title"><i class="fas fa-wave-square" style="color:#1565c0;"></i> MACD金叉/死叉信号</div>
        <div style="text-align:center;padding:18px 0;color:var(--text-light);font-size:13px;"><i class="fas fa-spinner fa-spin"></i> 正在扫描金叉...</div></div>`;
    }
    return `<div class="card"><div class="card-title"><i class="fas fa-wave-square" style="color:#1565c0;"></i> MACD金叉/死叉信号</div>
      <div style="text-align:center;padding:10px 0;">
        <div style="font-size:13px;color:var(--text-secondary);margin-bottom:10px;">暂无金叉信号数据</div>
        <button class="scan-btn" style="background:var(--primary);border:none;color:#fff;" onclick="scanMacd()"><i class="fas fa-radar"></i> 扫描金叉信号</button>
      </div></div>`;
  }

  const aboveCount = macdResults.filter(s => s.macdState.above).length;
  let html = `<div class="card macd-signal-card">
    <div class="card-title"><i class="fas fa-wave-square" style="color:#1565c0;"></i> MACD金叉/死叉信号
      <span style="margin-left:auto;display:flex;gap:6px;align-items:center;">
        <span class="macd-mini-badge golden">金叉 ${golden}</span>
        ${dead > 0 ? `<span class="macd-mini-badge dead">死叉 ${dead}</span>` : ''}
        <span style="cursor:pointer;text-decoration:underline;font-size:11px;color:var(--primary);" onclick="scanMacd()">刷新</span>
      </span>
    </div>`;

  macdResults.slice(0, 8).forEach(s => {
    const st = s.macdState;
    const priceColor = s.chg >= 0 ? 'var(--red)' : 'var(--green)';
    html += `
      <div class="signal-card ${st.above ? 'buy' : ''}" onclick="openScanStockDetail('${s.code}','${s.name}',${s.price},${s.chg},${s.high},${s.low},${s.macd_score})">
        <div class="sc-header">
          <div>
            <span class="sc-name">${s.name}</span>
            <span class="sc-code">${s.code}</span>
            <span class="macd-mini-badge ${st.above ? 'golden' : 'dead'}" style="${st.above ? '' : 'background:#fff7ed;color:#e67e22;'}">${st.above ? '零轴上' : '零轴下'}</span>
          </div>
          <span class="sc-badge" style="background:#e8f5e9;color:#2e7d32;">金叉</span>
        </div>
        <div class="sc-body">
          <div class="sc-metric"><strong>${s.macd_score}</strong>MACD评分</div>
          <div class="sc-metric"><strong style="color:#e74c3c;">${s.main_net_wan ? s.main_net_wan + '万' : '-'}</strong>净流入</div>
          <div class="sc-metric"><strong style="color:${priceColor};">¥${s.price.toFixed(2)}</strong><span style="font-size:10px;color:${priceColor};">${s.chg >= 0 ? '+' : ''}${s.chg.toFixed(2)}%</span></div>
        </div>
        <div class="sc-advice">金叉第 ${st.daysSinceGolden != null ? st.daysSinceGolden : '-'} 天 · DIF ${st.dif.toFixed(2)} / DEA ${st.dea.toFixed(2)} · MACD柱 ${st.bar >= 0 ? '+' : ''}${st.bar.toFixed(2)}</div>
      </div>
    `;
  });

  if (dead > 0) {
    html += `<div class="card-title" style="padding:12px 4px 6px;font-size:13px;"><i class="fas fa-exclamation-triangle" style="color:#e74c3c;"></i> 背离预警 · 净流入为正但 MACD 死叉</div>`;
    macdDeadResults.slice(0, 4).forEach(s => {
      const st = s.macdState;
      const priceColor = s.chg >= 0 ? 'var(--red)' : 'var(--green)';
      html += `
        <div class="signal-card" style="border-left:3px solid var(--red);" onclick="openScanStockDetail('${s.code}','${s.name}',${s.price},${s.chg},${s.high},${s.low},0)">
          <div class="sc-header">
            <div><span class="sc-name">${s.name}</span><span class="sc-code">${s.code}</span></div>
            <span class="sc-badge" style="background:#fef2f2;color:#e74c3c;">死叉</span>
          </div>
          <div class="sc-body">
            <div class="sc-metric"><strong style="color:#e74c3c;">${s.main_net_wan ? s.main_net_wan + '万' : '-'}</strong>净流入</div>
            <div class="sc-metric"><strong style="color:${priceColor};">¥${s.price.toFixed(2)}</strong><span style="font-size:10px;color:${priceColor};">${s.chg >= 0 ? '+' : ''}${s.chg.toFixed(2)}%</span></div>
            <div class="sc-metric"><strong>DIF ${st.dif.toFixed(2)}</strong></div>
          </div>
          <div class="sc-risk">⚠ 资金流入但技术走弱，注意追高风险</div>
        </div>
      `;
    });
  }

  html += `</div>`;
  return html;
}

function renderSignals() {
  const signals = allStocks.map(s => ({...s, sig: generateSignal(s)}));
  const buySignals = signals.filter(s => s.sig.action === 'STRONG_BUY' || s.sig.action === 'BUY');
  const watchSignals = signals.filter(s => s.sig.action === 'WATCH');

  let html = '';

  // MACD 金叉/死叉 统一信号流（置顶，实时性最强）
  html += renderMacdSignalSection();

  // 尾盘选股信号流
  html += renderTailendSignalSection();

  if (buySignals.length > 0) {
    html += `<div class="card-title" style="padding:0 4px 8px;"><i class="fas fa-fire" style="color:var(--red);"></i> 买入信号 (${buySignals.length})</div>`;
    html += `<div style="font-size:11px;color:var(--text-light);padding:0 4px 12px;line-height:1.6;">
      <i class="fas fa-info-circle"></i> 买入价=挂单买入点位 | 卖出价=止盈目标 | 止损价=风险底线<br>
      策略: 强烈买入(现价-0.5%买入, +6%止盈) | 买入(现价-1.5%买入, +4%止盈)
    </div>`;
    buySignals.forEach(s => {
      const advice = getAdvice(s, s.sig);
      const risk = getRisk(s);
      const tp = calcTradePrices(s, s.sig);
      html += `
        <div class="signal-card ${s.sig.action === 'STRONG_BUY' ? 'buy' : ''}" onclick="openStockDetail('${s.code}')">
          <div class="sc-header">
            <div>
              <span class="sc-name">${s.name}</span>
              <span class="sc-code">${s.code}</span>
            </div>
            <span class="sc-badge" style="background:${s.sig.bg};color:${s.sig.color}">${s.sig.cn}</span>
          </div>
          <div class="sc-body">
            <div class="sc-metric"><strong>${s.composite_score}</strong>综合得分</div>
            <div class="sc-metric"><strong>${s.signal_count}/7</strong>信号命中</div>
            <div class="sc-metric"><strong style="color:${s.change_percent >= 0 ? 'var(--red)' : 'var(--green)'};">¥${s.price.toFixed(2)}</strong><span style="font-size:10px;color:${s.change_percent >= 0 ? 'var(--red)' : 'var(--green)'};">${s.change_percent >= 0 ? '+' : ''}${s.change_percent.toFixed(2)}%</span></div>
          </div>
          ${tp ? `
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin:8px 0;padding:8px;background:var(--bg);border-radius:8px;">
            <div style="text-align:center;">
              <div style="font-size:10px;color:var(--text-light);">买入价</div>
              <div style="font-size:16px;font-weight:700;color:var(--primary);">¥${tp.buyPrice.toFixed(2)}</div>
              <div style="font-size:9px;color:var(--text-light);">+${tp.profitPct.toFixed(1)}%→卖出</div>
            </div>
            <div style="text-align:center;border-left:1px solid var(--border);border-right:1px solid var(--border);">
              <div style="font-size:10px;color:var(--text-light);">卖出价</div>
              <div style="font-size:16px;font-weight:700;color:var(--red);">¥${tp.sellPrice.toFixed(2)}</div>
              <div style="font-size:9px;color:var(--red);">+${tp.profitPct.toFixed(1)}%</div>
            </div>
            <div style="text-align:center;">
              <div style="font-size:10px;color:var(--text-light);">止损价</div>
              <div style="font-size:16px;font-weight:700;color:var(--green);">¥${tp.stopLoss.toFixed(2)}</div>
              <div style="font-size:9px;color:var(--green);">${tp.lossPct.toFixed(1)}%</div>
            </div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-secondary);padding:0 4px;">
            <span>盈亏比: <strong style="color:${tp.ratio >= 2 ? 'var(--red)' : 'var(--orange)'};">${tp.ratio.toFixed(1)}:1</strong></span>
            <span>预期收益: <strong style="color:var(--red);">+${tp.profitPct.toFixed(1)}%</strong> | 最大亏损: <strong style="color:var(--green);">${tp.lossPct.toFixed(1)}%</strong></span>
          </div>
          ` : ''}
          <div class="sc-advice">${advice}</div>
          <div class="sc-risk">⚠ ${risk}</div>
        </div>
      `;
    });
  }

  if (watchSignals.length > 0) {
    html += `<div class="card-title" style="padding:12px 4px 8px;"><i class="fas fa-eye" style="color:var(--orange);"></i> 关注列表 (${watchSignals.length})</div>`;
    watchSignals.slice(0, 10).forEach(s => {
      html += `
        <div class="signal-card watch" onclick="openStockDetail('${s.code}')">
          <div class="sc-header">
            <div>
              <span class="sc-name">${s.name}</span>
              <span class="sc-code">${s.code}</span>
            </div>
            <span class="sc-badge" style="background:${s.sig.bg};color:${s.sig.color}">${s.sig.cn}</span>
          </div>
          <div class="sc-body">
            <div class="sc-metric"><strong>${s.composite_score}</strong>综合得分</div>
            <div class="sc-metric"><strong>${s.signal_count}/7</strong>信号命中</div>
            <div class="sc-metric"><strong style="color:${s.change_percent >= 0 ? 'var(--red)' : 'var(--green)'};">¥${s.price.toFixed(2)}</strong><span style="font-size:10px;color:${s.change_percent >= 0 ? 'var(--red)' : 'var(--green)'};">${s.change_percent >= 0 ? '+' : ''}${s.change_percent.toFixed(2)}%</span></div>
          </div>
        </div>
      `;
    });
  }

  if (buySignals.length === 0 && watchSignals.length === 0 && macdResults.length === 0 && macdDeadResults.length === 0) {
    html += `<div class="empty-state"><div class="empty-icon">📊</div><div class="empty-text">暂无买卖信号</div></div>`;
  }

  document.getElementById('page-signals').innerHTML = html;
}

// --- Portfolio Page ---
function renderPortfolio() {
  const totalCost = portfolio.reduce((sum, h) => sum + h.shares * h.buyPrice, 0);
  const currentValue = portfolio.reduce((sum, h) => {
    const stock = allStocks.find(s => s.code === h.code);
    const price = stock ? stock.price : h.buyPrice;
    return sum + h.shares * price;
  }, 0);
  const pnl = currentValue - totalCost;
  const pnlPct = totalCost > 0 ? (pnl / totalCost * 100) : 0;

  let html = `
    <div class="portfolio-summary">
      <div class="total-label">持仓市值</div>
      <div class="total-val">¥${currentValue.toFixed(2)}</div>
      <div class="pnl ${pnl >= 0 ? 'pos' : 'neg'}">
        ${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)} (${pnl >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%)
      </div>
      <div class="pnl-row">
        <div class="pnl-item"><strong>¥${totalCost.toFixed(0)}</strong>买入成本</div>
        <div class="pnl-item"><strong>${portfolio.length}</strong>持仓只数</div>
        <div class="pnl-item"><strong>${pnl >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%</strong>总收益率</div>
      </div>
    </div>
  `;

  if (portfolio.length === 0) {
    html += `
      <div class="card">
        <div class="empty-state">
          <div class="empty-icon">💼</div>
          <div class="empty-text">暂无持仓<br><br>去选股页面买入股票开始模拟交易</div>
          <div class="chip active" style="margin-top:12px;padding:10px 20px;" onclick="switchTab('stocks')">去选股</div>
        </div>
      </div>
    `;
  } else {
    html += `<div class="card"><div class="card-title"><i class="fas fa-list"></i> 持仓明细</div>`;
    portfolio.forEach((h, idx) => {
      const stock = allStocks.find(s => s.code === h.code);
      const currentPrice = stock ? stock.price : h.buyPrice;
      const cost = h.shares * h.buyPrice;
      const value = h.shares * currentPrice;
      const pnl = value - cost;
      const pnlPct = cost > 0 ? (pnl / cost * 100) : 0;
      const name = stock ? stock.name : h.name;
      const sig = stock ? generateSignal(stock) : null;

      html += `
        <div class="holding-row">
          <div class="h-info" onclick="openStockDetail('${h.code}')">
            <div class="h-name">${name} ${sig ? `<span class="stock-signal" style="background:${sig.bg};color:${sig.color};font-size:10px;">${sig.cn}</span>` : ''}</div>
            <div class="h-code">${h.code}</div>
            <div class="h-shares">${h.shares}股 @ ¥${h.buyPrice.toFixed(2)} | 现价 ¥${currentPrice.toFixed(2)}</div>
          </div>
          <div class="h-pnl">
            <div class="h-pnl-val" style="color:${pnl >= 0 ? 'var(--red)' : 'var(--green)'}">${pnl >= 0 ? '+' : ''}${pnl.toFixed(0)}</div>
            <div class="h-pnl-pct" style="color:${pnl >= 0 ? 'var(--red)' : 'var(--green)'}">${pnl >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%</div>
          </div>
          <div class="h-actions">
            <button class="h-btn sell" onclick="sellHolding(${idx})">卖出</button>
            <button class="h-btn del" onclick="removeHolding(${idx})">删除</button>
          </div>
        </div>
      `;
    });
    html += `</div>`;
    html += `<button class="action-btn sell" style="margin-top:12px;" onclick="clearPortfolio()"><i class="fas fa-trash"></i> 清空持仓</button>`;
  }

  document.getElementById('page-portfolio').innerHTML = html;
}

function sellHolding(idx) {
  const h = portfolio[idx];
  const stock = allStocks.find(s => s.code === h.code);
  const currentPrice = stock ? stock.price : h.buyPrice;
  const pnl = h.shares * (currentPrice - h.buyPrice);
  const pnlStr = pnl >= 0 ? `盈利+${pnl.toFixed(0)}` : `亏损${pnl.toFixed(0)}`;
  if (confirm(`确认卖出 ${h.name} ${h.shares}股？\n${pnlStr}元`)) {
    portfolio.splice(idx, 1);
    savePortfolio();
    showToast('卖出成功');
    renderPortfolio();
  }
}

function removeHolding(idx) {
  if (confirm('确认删除该持仓记录？（不计算盈亏）')) {
    portfolio.splice(idx, 1);
    savePortfolio();
    showToast('已删除');
    renderPortfolio();
  }
}

function clearPortfolio() {
  if (confirm('确认清空所有持仓？此操作不可撤销。')) {
    portfolio = [];
    savePortfolio();
    showToast('持仓已清空');
    renderPortfolio();
  }
}

// --- Stock Detail Modal ---
let radarChart = null;
let klineChart = null;
let currentKlinePeriod = 'daily';

// K线图数据获取与渲染
function switchKlinePeriod(period, btn) {
  document.querySelectorAll('.kline-tab').forEach(t => t.classList.remove('active'));
  btn.classList.add('active');
  currentKlinePeriod = period;
  loadKlineData(currentStock.code, period);
}

function loadKlineData(code, period) {
  const loadingEl = document.getElementById('kline-loading');
  const chartEl = document.getElementById('kline-chart');
  if (loadingEl) loadingEl.style.display = 'block';
  if (chartEl) chartEl.style.display = 'none';

  // 东方财富K线接口
  const secid = code.startsWith('sh') ? '1.' + code.substring(2) : '0.' + code.substring(2);
  const klt = period === 'daily' ? '101' : period === 'weekly' ? '102' : '103';
  const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${secid}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58&klt=${klt}&fqt=1&end=20500101&lmt=120`;

  fetch(url)
    .then(resp => resp.json())
    .then(data => {
      if (!data || !data.data || !data.data.klines) {
        if (loadingEl) loadingEl.innerHTML = '<i class="fas fa-exclamation-circle"></i> 暂无K线数据';
        return;
      }
      
      const klines = data.data.klines;
      const dates = [];
      const ohlc = [];
      const volumes = [];
      const ma5Data = [];
      const ma10Data = [];
      const ma20Data = [];
      
      klines.forEach(line => {
        const parts = line.split(',');
        const date = parts[0];
        const open = parseFloat(parts[1]);
        const close = parseFloat(parts[2]);
        const high = parseFloat(parts[3]);
        const low = parseFloat(parts[4]);
        const volume = parseInt(parts[5]);
        
        dates.push(date);
        ohlc.push([open, close, low, high]);
        volumes.push(volume);
      });
      
      // 计算均线
      for (let i = 0; i < ohlc.length; i++) {
        const close = ohlc[i][1];
        ma5Data.push(i >= 4 ? avg(ohlc.slice(i - 4, i + 1).map(d => d[1])) : null);
        ma10Data.push(i >= 9 ? avg(ohlc.slice(i - 9, i + 1).map(d => d[1])) : null);
        ma20Data.push(i >= 19 ? avg(ohlc.slice(i - 19, i + 1).map(d => d[1])) : null);
      }
      
      if (loadingEl) loadingEl.style.display = 'none';
      if (chartEl) chartEl.style.display = 'block';
      
      renderKline(dates, ohlc, volumes, ma5Data, ma10Data, ma20Data);
    })
    .catch(err => {
      if (loadingEl) loadingEl.innerHTML = '<i class="fas fa-exclamation-triangle"></i> K线数据加载失败';
    });
}

function avg(arr) {
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function renderKline(dates, ohlc, volumes, ma5, ma10, ma20) {
  const el = document.getElementById('kline-chart');
  if (!el) return;
  
  if (klineChart) klineChart.dispose();
  klineChart = echarts.init(el);
  
  // 计算 MACD（用于副图）
  const closes = ohlc.map(d => d[1]);
  const macdObj = calcMacd(closes);
  const difArr = macdObj.dif;
  const deaArr = macdObj.dea;
  const macdBar = macdObj.bar;

  klineChart.setOption({
    animation: false,
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'cross' },
      formatter: function(params) {
        let html = `<div style="font-size:12px;">${params[0].axisValue}</div>`;
        const kData = ohlc[params[0].dataIndex];
        if (kData) {
          const color = kData[1] >= kData[0] ? '#e74c3c' : '#27ae60';
          html += `<div style="color:${color};">开:${kData[0]} 收:${kData[1]}<br>低:${kData[2]} 高:${kData[3]}</div>`;
        }
        params.forEach(p => {
          if (p.seriesName.startsWith('MA') && p.value != null) {
            html += `<div style="color:${p.color};">${p.seriesName}: ${p.value.toFixed(2)}</div>`;
          }
        });
        const difP = params.find(p => p.seriesName === 'DIF');
        const deaP = params.find(p => p.seriesName === 'DEA');
        const macdP = params.find(p => p.seriesName === 'MACD');
        if (macdP) {
          const idx = macdP.dataIndex;
          const v = macdBar[idx] != null ? macdBar[idx] : 0;
          html += `<div style="color:#1565c0;">DIF: ${difP && difP.value != null ? difP.value.toFixed(2) : '-'}</div>`;
          html += `<div style="color:#e67e22;">DEA: ${deaP && deaP.value != null ? deaP.value.toFixed(2) : '-'}</div>`;
          html += `<div style="color:${v >= 0 ? '#e74c3c' : '#27ae60'};">MACD: ${v >= 0 ? '+' : ''}${v.toFixed(2)}</div>`;
        }
        return html;
      }
    },
    axisPointer: { link: { xAxisIndex: 'all' } },
    grid: [
      { left: '8%', right: '3%', top: '4%', height: '44%' },
      { left: '8%', right: '3%', top: '52%', height: '16%' },
      { left: '8%', right: '3%', top: '71%', height: '21%' }
    ],
    xAxis: [
      { type: 'category', data: dates, scale: true, boundaryGap: false,
        splitLine: { show: false }, axisLabel: { fontSize: 10, color: '#9ca3af' },
        min: Math.max(0, dates.length - 60), max: dates.length - 1 },
      { type: 'category', gridIndex: 1, data: dates, scale: true, boundaryGap: false,
        splitLine: { show: false }, axisLabel: { show: false },
        min: Math.max(0, dates.length - 60), max: dates.length - 1 },
      { type: 'category', gridIndex: 2, data: dates, scale: true, boundaryGap: false,
        splitLine: { show: false }, axisLabel: { show: false },
        min: Math.max(0, dates.length - 60), max: dates.length - 1 }
    ],
    yAxis: [
      { scale: true, splitLine: { lineStyle: { color: '#f0f0f0' } },
        axisLabel: { fontSize: 10, color: '#9ca3af' } },
      { gridIndex: 1, splitNumber: 2, axisLabel: { fontSize: 9, color: '#9ca3af' },
        splitLine: { show: false } },
      { gridIndex: 2, splitNumber: 2, axisLabel: { fontSize: 9, color: '#9ca3af' },
        splitLine: { show: false } }
    ],
    dataZoom: [
      { type: 'inside', xAxisIndex: [0, 1, 2], start: Math.max(0, 100 - 60/dates.length*100), end: 100 },
      { show: true, type: 'slider', xAxisIndex: [0, 1, 2], bottom: 0, height: 16,
        start: Math.max(0, 100 - 60/dates.length*100), end: 100 }
    ],
    series: [
      { name: 'K线', type: 'candlestick', data: ohlc,
        itemStyle: {
          color: '#e74c3c', color0: '#27ae60',
          borderColor: '#e74c3c', borderColor0: '#27ae60'
        },
        markMA: false
      },
      { name: 'MA5', type: 'line', data: ma5, smooth: true, symbol: 'none',
        lineStyle: { width: 1, color: '#f39c12' } },
      { name: 'MA10', type: 'line', data: ma10, smooth: true, symbol: 'none',
        lineStyle: { width: 1, color: '#667eea' } },
      { name: 'MA20', type: 'line', data: ma20, smooth: true, symbol: 'none',
        lineStyle: { width: 1, color: '#e84393' } },
      { name: '成交量', type: 'bar', xAxisIndex: 1, yAxisIndex: 1, data: volumes,
        itemStyle: { color: function(params) {
          const idx = params.dataIndex;
          return ohlc[idx] && ohlc[idx][1] >= ohlc[idx][0] ? 'rgba(231,76,60,0.5)' : 'rgba(39,174,96,0.5)';
        }}
      },
      { name: 'MACD', type: 'bar', xAxisIndex: 2, yAxisIndex: 2, data: macdBar,
        itemStyle: { color: function(params) {
          return params.data >= 0 ? 'rgba(231,76,60,0.6)' : 'rgba(39,174,96,0.6)';
        }}
      },
      { name: 'DIF', type: 'line', xAxisIndex: 2, yAxisIndex: 2, data: difArr, smooth: true, symbol: 'none',
        lineStyle: { width: 1, color: '#1565c0' } },
      { name: 'DEA', type: 'line', xAxisIndex: 2, yAxisIndex: 2, data: deaArr, smooth: true, symbol: 'none',
        lineStyle: { width: 1, color: '#e67e22' } }
    ]
  });
}

function openStockDetail(code) {
  const stock = allStocks.find(s => s.code === code);
  if (!stock) return;
  currentStock = stock;
  const sig = generateSignal(stock);
  const advice = getAdvice(stock, sig);
  const risk = getRisk(stock);
  const isInPortfolio = portfolio.some(h => h.code === code);

  const factorNorms = {
    main_net_inflow: stock.main_net_inflow_norm || 0,
    main_5d_inflow: stock.main_5d_inflow_norm || 0,
    main_in_days: stock.main_in_days_norm || 0,
    capital_score: stock.capital_score || 0,
    major_force_sig: stock.major_force_sig * 100,
    institution_sig: stock.institution_sig * 100,
    margin_in_days: stock.margin_in_days_norm || 0,
  };

  document.getElementById('modal-content').innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-close" onclick="closeStockDetail()">&times;</div>
    <div class="modal-header">
      <div class="stock-name-lg">${stock.name}</div>
      <div class="stock-code-lg">${stock.code}</div>
      <div style="margin-top:8px;">
        <span class="stock-signal" style="background:${sig.bg};color:${sig.color};font-size:13px;padding:4px 14px;">${sig.cn}</span>
        <span style="font-size:13px;color:var(--text-secondary);margin-left:8px;">综合得分 <strong style="font-size:18px;color:${sig.color}">${stock.composite_score}</strong></span>
      </div>
    </div>

    <div class="card" style="margin:0 12px 10px;">
      <div class="card-title"><i class="fas fa-chart-radar"></i> 因子雷达图</div>
      <div id="radar-chart" class="radar-container"></div>
    </div>

    <div class="card" style="margin:0 12px 10px;">
      <div class="card-title">
        <i class="fas fa-candlestick-chart"></i> K线图
        <div style="margin-left:auto;display:flex;gap:4px;">
          <button class="kline-tab active" onclick="switchKlinePeriod('daily',this)">日K</button>
          <button class="kline-tab" onclick="switchKlinePeriod('weekly',this)">周K</button>
          <button class="kline-tab" onclick="switchKlinePeriod('monthly',this)">月K</button>
        </div>
      </div>
      <div id="kline-chart" style="width:100%;height:300px;"></div>
      <div id="kline-loading" style="text-align:center;padding:40px 0;color:var(--text-light);font-size:13px;">
        <i class="fas fa-spinner fa-spin"></i> 加载K线数据中...
      </div>
    </div>

    <div class="card" style="margin:0 12px 10px;">
      <div class="card-title"><i class="fas fa-list-alt"></i> 因子明细</div>
      ${Object.entries(FACTOR_WEIGHTS).map(([key, info]) => {
        const val = factorNorms[key];
        const barColor = val > 60 ? '#e74c3c' : val > 30 ? '#f39c12' : '#d1d5db';
        return `
          <div class="factor-row">
            <div class="f-name">${info.name}</div>
            <div class="f-bar-bg"><div class="f-bar" style="width:${val}%;background:${barColor};"></div></div>
            <div class="f-val">${val.toFixed(0)}</div>
          </div>
        `;
      }).join('')}
    </div>

    <div class="card" style="margin:0 12px 10px;">
      <div class="card-title"><i class="fas fa-chart-line"></i> 实时行情</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:13px;padding:4px 0;">
        <div>最新价: <strong style="color:${stock.change_percent >= 0 ? 'var(--red)' : 'var(--green)'};font-size:18px;">¥${stock.price.toFixed(2)}</strong></div>
        <div>涨跌幅: <strong style="color:${stock.change_percent >= 0 ? 'var(--red)' : 'var(--green)'};">${stock.change_percent >= 0 ? '+' : ''}${stock.change_percent.toFixed(2)}%</strong></div>
        <div>涨跌额: <strong style="color:${stock.change_percent >= 0 ? 'var(--red)' : 'var(--green)'};">${stock.change_amount >= 0 ? '+' : ''}${stock.change_amount.toFixed(2)}</strong></div>
        <div>昨收: <strong>¥${stock.prev_close ? stock.prev_close.toFixed(2) : '-'}</strong></div>
        <div>今开: <strong>¥${stock.open ? stock.open.toFixed(2) : '-'}</strong></div>
        <div>最高: <strong style="color:var(--red);">¥${stock.high ? stock.high.toFixed(2) : '-'}</strong></div>
        <div>最低: <strong style="color:var(--green);">¥${stock.low ? stock.low.toFixed(2) : '-'}</strong></div>
        <div>换手率: <strong>${stock.turnover_rate ? stock.turnover_rate.toFixed(2) + '%' : '-'}</strong></div>
        <div>PE(TTM): <strong>${stock.pe_ratio ? stock.pe_ratio.toFixed(1) : '-'}</strong></div>
        <div>PB: <strong>${stock.pb_ratio ? stock.pb_ratio.toFixed(2) : '-'}</strong></div>
        <div>总市值: <strong>${stock.market_cap ? stock.market_cap.toFixed(0) + '亿' : '-'}</strong></div>
      </div>
    </div>

    <div class="card" style="margin:0 12px 10px;">
      <div class="card-title"><i class="fas fa-info-circle"></i> 资金流数据</div>
      <div style="font-size:13px;line-height:2;">
        ${stock.main_net_inflow > 0 ? `<div>主力净流入: <strong style="color:var(--red);">+${(stock.main_net_inflow/10000).toFixed(1)}万</strong></div>` : ''}
        ${stock.main_5d_inflow > 0 ? `<div>5日累计流入: <strong style="color:var(--red);">+${(stock.main_5d_inflow/10000).toFixed(1)}万</strong></div>` : ''}
        ${stock.main_in_days > 0 ? `<div>连续流入天数: <strong>${stock.main_in_days}天</strong></div>` : ''}
        ${stock.capital_score > 0 ? `<div>资金评分: <strong>${stock.capital_score.toFixed(1)}</strong></div>` : ''}
        ${stock.comp_score > 0 ? `<div>基本面评分: <strong>${stock.comp_score.toFixed(1)}</strong></div>` : ''}
        ${stock.major_force_sig > 0 ? `<div>主力抢筹: <strong style="color:var(--red);">已触发</strong></div>` : ''}
        ${stock.institution_sig > 0 ? `<div>机构接盘: <strong style="color:var(--red);">已触发</strong></div>` : ''}
        ${stock.margin_in_days > 0 ? `<div>两融连续扩大: <strong>${stock.margin_in_days}天</strong></div>` : ''}
      </div>
    </div>

    ${stock.macdState ? `
    <div class="card" style="margin:0 12px 10px;border:1px solid #1565c0;">
      <div class="card-title" style="color:#1565c0;"><i class="fas fa-wave-square"></i> MACD 指标</div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;text-align:center;font-size:13px;padding:4px 0;">
        <div><div style="font-size:11px;color:var(--text-light);margin-bottom:2px;">DIF</div><strong style="color:#1565c0;font-size:18px;">${stock.macdState.dif.toFixed(2)}</strong></div>
        <div><div style="font-size:11px;color:var(--text-light);margin-bottom:2px;">DEA</div><strong style="color:#e67e22;font-size:18px;">${stock.macdState.dea.toFixed(2)}</strong></div>
        <div><div style="font-size:11px;color:var(--text-light);margin-bottom:2px;">MACD柱</div><strong style="color:${stock.macdState.bar >= 0 ? 'var(--red)' : 'var(--green)'};font-size:18px;">${stock.macdState.bar >= 0 ? '+' : ''}${stock.macdState.bar.toFixed(2)}</strong></div>
      </div>
      <div style="text-align:center;font-size:12px;padding-top:8px;">
        ${stock.macdState.above ? '<span class="stock-signal" style="background:#e8f5e9;color:#2e7d32;">零轴上方</span>' : '<span class="stock-signal" style="background:#fff7ed;color:#e67e22;">零轴下方</span>'}
        ${stock.macdState.fresh ? '<span class="stock-signal" style="background:#e3f2fd;color:#1565c0;margin-left:6px;">新鲜金叉</span>' : '<span class="stock-signal" style="background:#f3f4f6;color:#95a5a6;margin-left:6px;">金叉延续</span>'}
        ${stock.macdState.daysSinceGolden != null ? `<span style="margin-left:6px;color:var(--text-light);">金叉第 ${stock.macdState.daysSinceGolden} 天</span>` : ''}
      </div>
    </div>` : ''}

    ${(() => {
      const tp = calcTradePrices(stock, sig);
      if (!tp) return '';
      return `
    <div class="card" style="margin:0 12px 10px;border:1px solid var(--primary);">
      <div class="card-title" style="color:var(--primary);"><i class="fas fa-bullseye"></i> 交易计划</div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;text-align:center;margin-bottom:10px;">
        <div style="padding:10px 4px;background:var(--bg);border-radius:8px;">
          <div style="font-size:11px;color:var(--text-light);margin-bottom:4px;">买入价</div>
          <div style="font-size:20px;font-weight:700;color:var(--primary);">¥${tp.buyPrice.toFixed(2)}</div>
          <div style="font-size:10px;color:var(--text-light);margin-top:2px;">挂单买入</div>
        </div>
        <div style="padding:10px 4px;background:var(--red-light);border-radius:8px;">
          <div style="font-size:11px;color:var(--text-light);margin-bottom:4px;">卖出价</div>
          <div style="font-size:20px;font-weight:700;color:var(--red);">¥${tp.sellPrice.toFixed(2)}</div>
          <div style="font-size:10px;color:var(--red);margin-top:2px;">+${tp.profitPct.toFixed(1)}% 止盈</div>
        </div>
        <div style="padding:10px 4px;background:var(--green-light);border-radius:8px;">
          <div style="font-size:11px;color:var(--text-light);margin-bottom:4px;">止损价</div>
          <div style="font-size:20px;font-weight:700;color:var(--green);">¥${tp.stopLoss.toFixed(2)}</div>
          <div style="font-size:10px;color:var(--green);margin-top:2px;">${tp.lossPct.toFixed(1)}% 止损</div>
        </div>
      </div>
      <div style="display:flex;justify-content:space-around;font-size:12px;padding:6px 0;border-top:1px solid var(--border);">
        <div>盈亏比: <strong style="color:${tp.ratio >= 2 ? 'var(--red)' : 'var(--orange)'};font-size:15px;">${tp.ratio.toFixed(1)}:1</strong></div>
        <div>预期收益: <strong style="color:var(--red);font-size:15px;">+${tp.profitPct.toFixed(1)}%</strong></div>
        <div>最大亏损: <strong style="color:var(--green);font-size:15px;">${tp.lossPct.toFixed(1)}%</strong></div>
      </div>
      <button class="action-btn" style="margin:12px 0 0;background:var(--primary);" onclick="copyConditionOrder('${stock.code}')"><i class="fas fa-clipboard"></i> 复制涨乐条件单</button>
    </div>`;
    })()}

    <div class="card" style="margin:0 12px 10px;">
      <div class="card-title"><i class="fas fa-lightbulb"></i> 操作建议</div>
      <div class="advice-box">${advice}</div>
      <div class="risk-box">⚠ ${risk}</div>
    </div>

    <div style="padding:0 12px 20px;">
      ${isInPortfolio
        ? `<button class="action-btn sell" onclick="openTradeModal('sell')"><i class="fas fa-arrow-down"></i> 卖出</button>`
        : `<button class="action-btn buy" onclick="openTradeModal('buy')"><i class="fas fa-arrow-up"></i> 买入</button>`
      }
    </div>
  `;

  document.getElementById('modal-overlay').classList.add('show');

  // Render radar chart
  setTimeout(() => {
    const radarEl = document.getElementById('radar-chart');
    if (radarEl) {
      if (radarChart) radarChart.dispose();
      radarChart = echarts.init(radarEl);
      radarChart.setOption({
        radar: {
          indicator: Object.entries(FACTOR_WEIGHTS).map(([k, v]) => ({name: v.name, max: 100})),
          shape: 'polygon',
          radius: '65%',
          axisName: {color: '#6b7280', fontSize: 11},
          splitArea: {areaStyle: {color: ['rgba(102,126,234,0.02)', 'rgba(102,126,234,0.05)']}},
          splitLine: {lineStyle: {color: '#e5e7eb'}},
          axisLine: {lineStyle: {color: '#e5e7eb'}},
        },
        series: [{
          type: 'radar',
          data: [{
            value: Object.entries(FACTOR_WEIGHTS).map(([k]) => factorNorms[k] || 0),
            areaStyle: {color: 'rgba(102,126,234,0.2)'},
            lineStyle: {color: '#667eea', width: 2},
            itemStyle: {color: '#667eea'},
          }]
        }]
      });
    }

    // Load K-line data
    currentKlinePeriod = 'daily';
    loadKlineData(stock.code, 'daily');
  }, 100);
}

function closeStockDetail() {
  document.getElementById('modal-overlay').classList.remove('show');
  if (radarChart) { radarChart.dispose(); radarChart = null; }
  if (klineChart) { klineChart.dispose(); klineChart = null; }
}

// --- Trade Modal ---
function openTradeModal(type) {
  currentTradeType = type;
  if (!currentStock) return;

  const stock = currentStock;
  const price = stock.price;
  const sig = generateSignal(stock);
  const tp = calcTradePrices(stock, sig);
  const suggestedBuyPrice = tp ? tp.buyPrice : price;

  document.getElementById('trade-modal').innerHTML = `
    <div class="modal-handle"></div>
    <div class="tm-title">${type === 'buy' ? '买入' : '卖出'} ${stock.name}</div>
    <div class="tm-row">
      <span class="tm-label">股票代码</span>
      <span class="tm-value">${stock.code}</span>
    </div>
    <div class="tm-row">
      <span class="tm-label">当前价格</span>
      <span class="tm-value" style="color:${stock.change_percent >= 0 ? 'var(--red)' : 'var(--green)'};">¥${price.toFixed(2)} <span style="font-size:12px;">${stock.change_percent >= 0 ? '+' : ''}${stock.change_percent.toFixed(2)}%</span></span>
    </div>
    ${tp ? `
    <div class="tm-row" style="background:var(--bg);border-radius:8px;padding:8px 12px;margin:4px 0;">
      <span class="tm-label" style="font-size:12px;">建议买入价</span>
      <span class="tm-value" style="color:var(--primary);font-weight:700;">¥${tp.buyPrice.toFixed(2)} <span style="font-size:10px;color:var(--text-light);">(现价-${((price-tp.buyPrice)/price*100).toFixed(1)}%)</span></span>
    </div>
    <div class="tm-row" style="background:var(--red-light);border-radius:8px;padding:8px 12px;margin:4px 0;">
      <span class="tm-label" style="font-size:12px;">止盈目标</span>
      <span class="tm-value" style="color:var(--red);font-weight:700;">¥${tp.sellPrice.toFixed(2)} <span style="font-size:10px;">(+${tp.profitPct.toFixed(1)}%)</span></span>
    </div>
    <div class="tm-row" style="background:var(--green-light);border-radius:8px;padding:8px 12px;margin:4px 0;">
      <span class="tm-label" style="font-size:12px;">止损价</span>
      <span class="tm-value" style="color:var(--green);font-weight:700;">¥${tp.stopLoss.toFixed(2)} <span style="font-size:10px;">(${tp.lossPct.toFixed(1)}%)</span></span>
    </div>
    ` : ''}
    ${type === 'buy' ? `
      <div class="tm-input-group">
        <div class="tm-input-label">买入数量（股）</div>
        <input type="number" class="tm-input" id="trade-shares" value="100" min="100" step="100" oninput="updateTradeTotal()">
        <div class="tm-quick">
          <button class="tm-quick-btn" onclick="setTradeShares(100)">100股</button>
          <button class="tm-quick-btn" onclick="setTradeShares(500)">500股</button>
          <button class="tm-quick-btn" onclick="setTradeShares(1000)">1000股</button>
          <button class="tm-quick-btn" onclick="setTradeShares(2000)">2000股</button>
        </div>
      </div>
      <div class="tm-row">
        <span class="tm-label">预计金额</span>
        <span class="tm-value" id="trade-total" style="color:var(--red);">¥${(100 * price).toFixed(2)}</span>
      </div>
      <button class="tm-confirm" onclick="confirmBuy()">确认买入</button>
    ` : `
      <div class="tm-row">
        <span class="tm-label">持仓数量</span>
        <span class="tm-value">${portfolio.find(h => h.code === stock.code)?.shares || 0}股</span>
      </div>
      <div class="tm-row">
        <span class="tm-label">买入成本</span>
        <span class="tm-value">¥${(portfolio.find(h => h.code === stock.code)?.buyPrice * portfolio.find(h => h.code === stock.code)?.shares || 0).toFixed(2)}</span>
      </div>
      <div class="tm-row">
        <span class="tm-label">当前市值</span>
        <span class="tm-value">¥${((portfolio.find(h => h.code === stock.code)?.shares || 0) * price).toFixed(2)}</span>
      </div>
      <button class="tm-confirm" style="background:var(--green);" onclick="confirmSell()">确认卖出</button>
    `}
  `;

  document.getElementById('trade-modal').classList.add('show');
  document.getElementById('modal-overlay').classList.add('show');
}

function closeTradeModal() {
  document.getElementById('trade-modal').classList.remove('show');
  if (!document.getElementById('modal-content').querySelector('.modal-handle')) {
    document.getElementById('modal-overlay').classList.remove('show');
  }
}

function setTradeShares(n) {
  const input = document.getElementById('trade-shares');
  if (input) { input.value = n; updateTradeTotal(); }
}

function updateTradeTotal() {
  const shares = parseInt(document.getElementById('trade-shares').value) || 0;
  const price = currentStock ? currentStock.price : 0;
  const total = (shares * price).toFixed(2);
  const el = document.getElementById('trade-total');
  if (el) el.textContent = `¥${total}`;
}

function confirmBuy() {
  const shares = parseInt(document.getElementById('trade-shares').value) || 0;
  if (shares < 100) { showToast('最少买入100股'); return; }

  const existing = portfolio.findIndex(h => h.code === currentStock.code);
  if (existing >= 0) {
    // Average cost
    const h = portfolio[existing];
    const totalCost = h.shares * h.buyPrice + shares * currentStock.price;
    h.shares += shares;
    h.buyPrice = totalCost / h.shares;
  } else {
    portfolio.push({
      code: currentStock.code,
      name: currentStock.name,
      shares: shares,
      buyPrice: currentStock.price,
      buyDate: new Date().toISOString(),
    });
  }
  savePortfolio();
  closeTradeModal();
  closeStockDetail();
  showToast(`买入成功 ${currentStock.name} ${shares}股`);
  renderPortfolio();
}

function confirmSell() {
  const idx = portfolio.findIndex(h => h.code === currentStock.code);
  if (idx < 0) { showToast('未找到持仓'); return; }
  const h = portfolio[idx];
  const pnl = h.shares * (currentStock.price - h.buyPrice);
  portfolio.splice(idx, 1);
  savePortfolio();
  closeTradeModal();
  closeStockDetail();
  showToast(`卖出成功 ${pnl >= 0 ? '盈利' : '亏损'} ${Math.abs(pnl).toFixed(0)}元`);
  renderPortfolio();
}

// --- Settings Page ---
function renderSettings() {
  const weights = loadWeights() || Object.fromEntries(
    Object.entries(FACTOR_WEIGHTS).map(([k, v]) => [k, v.weight])
  );

  let html = `
    <div class="setting-group">
      <div class="sg-title">因子权重配置</div>
      <div class="card">
        ${Object.entries(FACTOR_WEIGHTS).map(([key, info]) => {
          const w = weights[key] || 0;
          return `
            <div class="weight-slider">
              <div class="ws-label">${info.name}</div>
              <input type="range" min="0" max="1" step="0.05" value="${w}" oninput="onWeightChange('${key}', this.value, this)" style="flex:1; min-width:0; accent-color:var(--primary);">
              <div class="ws-val">${(w*100).toFixed(0)}%</div>
            </div>
          `;
        }).join('')}
        <div style="font-size:12px;color:var(--text-light);margin-top:10px;padding-top:10px;border-top:1px solid var(--border);">
          权重总和: <span id="weight-sum">${(Object.values(weights).reduce((a,b)=>a+b,0)*100).toFixed(0)}%</span>（拖动即时生效，已自动保存）
        </div>
      </div>
    </div>

    <div class="setting-group">
      <div class="sg-title">系统信息</div>
      <div class="card" style="padding:0;">
        <div class="setting-item">
          <span class="si-label">策略类型</span>
          <span class="si-value">资金流+情绪 7因子</span>
        </div>
        <div class="setting-item">
          <span class="si-label">目标市场</span>
          <span class="si-value">A股 (沪深)</span>
        </div>
        <div class="setting-item">
          <span class="si-label">数据来源</span>
          <span class="si-value">东方财富+新浪+腾讯</span>
        </div>
        <div class="setting-item">
          <span class="si-label">候选股票池</span>
          <span class="si-value">${allStocks.length} 只</span>
        </div>
        <div class="setting-item">
          <span class="si-label">数据更新日期</span>
          <span class="si-value">${DATA_UPDATE_DATE || '2026-07-17'}</span>
        </div>
      </div>
    </div>

    <div class="setting-group">
      <div class="sg-title">金叉信号提醒</div>
      <div class="card" style="padding:0;">
        <div class="setting-item" onclick="toggleMacdAlert()" style="cursor:pointer;">
          <span class="si-label"><i class="fas fa-bell"></i> 金叉提醒</span>
          <span class="si-value" style="color:${macdAlertEnabled ? 'var(--green)' : 'var(--text-light)'};">${macdAlertEnabled ? '已开启' : '已关闭'}</span>
        </div>
        <div class="setting-item">
          <span class="si-label">浏览器通知</span>
          <span class="si-value">${('Notification' in window) ? (Notification.permission === 'granted' ? '已授权' : (Notification.permission === 'denied' ? '已拒绝' : '未授权')) : '不支持'}</span>
        </div>
        <div class="setting-item" onclick="resetMacdKnown()" style="cursor:pointer;">
          <span class="si-label"><i class="fas fa-eraser"></i> 重置已知金叉</span>
          <span class="si-value">${Object.keys(macdKnownGolden).length} 只</span>
        </div>
      </div>
      <div style="font-size:11px;color:var(--text-light);padding:6px 4px 0;line-height:1.6;">
        每次扫描检测到「新出现的金叉」时，推送浏览器通知 + 应用内提示 + 振动。首次扫描仅建立基线不提醒；点「重置」可让当前金叉在下次扫描重新提醒。
      </div>
    </div>

    <div class="setting-group">
      <div class="sg-title">数据信息</div>
      <div class="card" style="padding:12px 16px;">
        <div style="font-size:13px;color:var(--text-light);line-height:1.8;">
          <div>行情数据更新: <strong style="color:var(--text);">${DATA_UPDATE_DATE || '2026-07-17'} 实时</strong></div>
          <div>数据来源: 东方财富(资金流+K线) + 新浪+腾讯(行情)</div>
          <div>股票池数量: <strong>${allStocks.length}只</strong></div>
          <div>自动刷新: <strong style="color:${autoRefreshEnabled ? 'var(--green)' : 'var(--text-light)'};">${autoRefreshEnabled ? '已开启(60秒)' : '已关闭'}</strong></div>
          <div>K线图: <strong style="color:var(--green);">已支持(日/周/月K)</strong></div>
          <div>全市场扫描: <strong style="color:var(--green);">已支持(5因子模型)</strong></div>
          <div>自动扫描: <strong style="color:${autoScanEnabled ? 'var(--green)' : 'var(--text-light)'};">${autoScanEnabled ? '交易时间30秒' : '已关闭'}</strong></div>
        </div>
      </div>
    </div>

    <div class="setting-group">
      <div class="sg-title">操作</div>
      <div class="card" style="padding:0;">
        <div class="setting-item" onclick="refreshData()" style="cursor:pointer;">
          <span class="si-label"><i class="fas fa-sync-alt"></i> 刷新数据</span>
          <span class="si-value">重新计算</span>
        </div>
        <div class="setting-item" onclick="exportPortfolio()" style="cursor:pointer;">
          <span class="si-label"><i class="fas fa-download"></i> 导出持仓</span>
          <span class="si-value">JSON</span>
        </div>
        <div class="setting-item" onclick="resetAll()" style="cursor:pointer;">
          <span class="si-label" style="color:var(--red);"><i class="fas fa-eraser"></i> 重置所有数据</span>
          <span class="si-value" style="color:var(--red);">清除</span>
        </div>
      </div>
    </div>

    <div class="setting-group">
      <div class="sg-title">关于</div>
      <div class="disclaimer-text">
        <strong>关于本系统</strong><br>
        本系统基于A股资金流和情绪因子进行量化选股，包含7因子打分模型、买卖信号生成器和模拟持仓跟踪功能。<br><br>
        <strong>风险提示</strong><br>
        1. 本系统仅提供基于公开市场数据的量化筛选结果，不构成任何投资建议。<br>
        2. 模拟持仓仅供学习参考，不涉及真实交易。<br>
        3. A股散户无法直接API自动下单，实际操作需通过券商客户端手动执行。<br>
        4. 投资有风险，决策需谨慎。
      </div>
    </div>
  `;

  document.getElementById('page-settings').innerHTML = html;
}

// P0-3: 权重实时调整（拖动滑块即时重算并保存）
function onWeightChange(key, val, inputEl) {
  const weights = loadWeights() || Object.fromEntries(Object.entries(FACTOR_WEIGHTS).map(([k, v]) => [k, v.weight]));
  weights[key] = parseFloat(val);
  saveWeights(weights);
  // 实时重算股池分数
  allStocks = computeScores(buildStockPool(), weights);
  // 更新本行百分比（不打断拖动）
  if (inputEl) {
    const row = inputEl.closest('.weight-slider');
    if (row) row.querySelector('.ws-val').textContent = Math.round(parseFloat(val) * 100) + '%';
  }
  // 更新总和
  const sumEl = document.getElementById('weight-sum');
  if (sumEl) sumEl.textContent = Math.round(Object.values(weights).reduce((a, b) => a + b, 0) * 100) + '%';
  // 重渲染受影响的页面（不重建设置页，避免滑块失焦）
  const activeTab = document.querySelector('.tab-item.active');
  if (activeTab) {
    const tabId = activeTab.getAttribute('data-tab');
    if (tabId === 'home') renderHome();
    else if (tabId === 'stocks') renderStocks();
    else if (tabId === 'signals') renderSignals();
    else if (tabId === 'scan') renderScan();
  }
}

function refreshData() {
  const weights = loadWeights();
  allStocks = computeScores(buildStockPool(), weights);
  showToast('数据已刷新');
  renderSettings();
}

function exportPortfolio() {
  const data = JSON.stringify(portfolio, null, 2);
  const blob = new Blob([data], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'portfolio.json';
  a.click();
  URL.revokeObjectURL(url);
  showToast('持仓已导出');
}

function resetAll() {
  if (confirm('确认清除所有数据？包括持仓记录和自定义权重。此操作不可撤销。')) {
    localStorage.removeItem('quant_portfolio');
    localStorage.removeItem('quant_weights');
    portfolio = [];
    allStocks = computeScores(buildStockPool());
    showToast('所有数据已重置');
    renderSettings();
  }
}

// --- Toast ---
function showToast(msg) {
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2000);
}

// --- Init ---
// 打开即自动启动：触发一次初始扫描（不限交易时段，fetch 失败则保留本地缓存兜底）
function kickStartScans() {
  if (macdAutoScanEnabled && !macdLoading) scanMacd();   // 金叉扫描 → 填充首页信号卡 + 金叉页
  if (autoScanEnabled && !scanLoading) scanMarket();      // 资金流扫描 → 填充资金流页
  // 尾盘扫描 → 填充首页尾盘卡片（首次或尾盘时段刷新）
  if (tailendAutoScanEnabled && !tailendLoading && (isTailendWindow() || !tailendHomeAttempted)) scanTailend();
}

// 重新渲染当前激活的页面（用于切回标签页时同步视图）
function rerenderActivePage() {
  const active = document.querySelector('.page.active');
  if (!active) return;
  const id = active.id.replace('page-', '');
  if (id) switchTab(id);
}

function init() {
  const savedWeights = loadWeights();
  allStocks = computeScores(buildStockPool(), savedWeights);
  lastRefreshTime = new Date().toLocaleTimeString('zh-CN', {hour:'2-digit', minute:'2-digit', second:'2-digit'});

  // 1) 优先加载本地缓存 → 打开即见数据，绝不空白/白屏
  loadScanCache();

  // 2) 渲染首页（含缓存数据）
  switchTab('home');

  // 3) 打开即自动启动数据引擎（不限交易时段，失败则保留缓存）
  kickStartScans();

  // 4) 实时价格 + 自动刷新定时器（循环仅在交易时段启动）
  startAutoRefresh();
  startAutoScan();

  // Close modal on overlay click
  document.getElementById('modal-overlay').addEventListener('click', function(e) {
    if (e.target === this) {
      closeStockDetail();
      closeTradeModal();
    }
  });

  // 切回标签页自动恢复：刷新价格 + 补救扫描 + 同步视图（均不限交易时段）
  document.addEventListener('visibilitychange', function() {
    if (!document.hidden) {
      if (autoRefreshEnabled) refreshRealtimePrices();
      kickStartScans();
      rerenderActivePage();
    }
  });
}

// Start app when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
