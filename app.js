'use strict';
/* BL-072 配偶者（特別）控除 vs 社保106万撤廃・130万の壁 世帯手取りチェッカー。参考目安（2026年12月時点・令和8年度改正基準） */
var STORAGE_KEY = 'spouse_tax_social_insurance_checker_v1';
var NENKIN_1GO = 215040;
var DEFAULTS = {
  selfIncome: 5000000, allowance: 10000, allowanceCap: 1360000, selfSocRate: 14.7,
  spouseIncome: 1290000, hours: 18, large: 'yes', age: 'u40', student: 'no', kokuho: 120000,
  socRateU40: 14.74, socRate40: 15.55
};

function num(v) { var n = Number(v); return (isFinite(n) && n > 0) ? n : 0; }

function salaryIncome(g) {
  g = num(g);
  if (g <= 2200000) return Math.max(0, g - 740000);
  if (g <= 3600000) return g - (g * 0.30 + 80000);
  if (g <= 6600000) return g - (g * 0.20 + 440000);
  if (g <= 8500000) return g - (g * 0.10 + 1100000);
  return g - 1950000;
}

function basicDeduction(income) {
  if (income <= 1320000) return 1040000;
  if (income <= 3360000) return 950000;
  if (income <= 4890000) return 680000;
  if (income <= 6550000) return 670000;
  if (income <= 23500000) return 620000;
  if (income <= 24000000) return 480000;
  if (income <= 24500000) return 320000;
  if (income <= 25000000) return 160000;
  return 0;
}

function incomeTaxBase(taxable) {
  var t = Math.floor(Math.max(0, taxable) / 1000) * 1000;
  var tax;
  if (t <= 1950000) tax = t * 0.05;
  else if (t <= 3300000) tax = t * 0.10 - 97500;
  else if (t <= 6950000) tax = t * 0.20 - 427500;
  else if (t <= 9000000) tax = t * 0.23 - 636000;
  else if (t <= 18000000) tax = t * 0.33 - 1536000;
  else if (t <= 40000000) tax = t * 0.40 - 2796000;
  else tax = t * 0.45 - 4796000;
  return Math.floor(tax * 1.021);
}

/* 配偶者（特別）控除。spouseIncome=配偶者の合計所得, selfTotal=本人合計所得, resident=住民税 */
function spouseDeduction(spouseIncome, selfTotal, resident) {
  if (selfTotal > 10000000 || spouseIncome > 1330000) return 0;
  var tier = selfTotal <= 9000000 ? 0 : (selfTotal <= 9500000 ? 1 : 2);
  var full = resident ? [330000, 220000, 110000] : [380000, 260000, 130000];
  var T = [
    [1000000, full], [1050000, [310000, 210000, 110000]], [1100000, [260000, 180000, 90000]],
    [1150000, [210000, 140000, 70000]], [1200000, [160000, 110000, 60000]], [1250000, [110000, 80000, 40000]],
    [1300000, [60000, 40000, 20000]], [1330000, [30000, 20000, 10000]]
  ];
  if (!resident) {
    if (spouseIncome <= 950000) return full[tier];
    if (spouseIncome <= 1000000) return [360000, 240000, 120000][tier];
  }
  for (var i = 0; i < T.length; i++) { if (spouseIncome <= T[i][0]) return T[i][1][tier]; }
  return 0;
}

function personTax(gross, social, deductionIT, deductionRes, ctx) {
  var income = salaryIncome(gross);
  var itTaxable = income - social - basicDeduction(income) - deductionIT;
  var it = incomeTaxBase(itTaxable);
  var res = 0;
  if (gross > 1190000) {
    var rTaxable = Math.max(0, income - social - 430000 - deductionRes);
    res = Math.floor(rTaxable * 0.10) + 5000;
  }
  return { income: income, incomeTax: it, residentTax: res };
}

function spouseSocial(inp, gross) {
  var student = inp.student === 'yes';
  var large = inp.large === 'yes';
  var hours = num(inp.hours);
  var rate = (inp.age === '40_64' ? num(inp.socRate40) : num(inp.socRateU40)) / 100;
  var enrolled = !student && ((large && hours >= 20) || hours >= 30);
  if (enrolled) {
    return { status: 'employer', label: '勤務先社保加入', amount: Math.floor(gross * rate), wageRequirementRemoved: gross < 1300000 };
  }
  if (gross < 1300000) return { status: 'no3', label: '第3号扶養内', amount: 0, wageRequirementRemoved: false };
  return { status: 'no1', label: '第1号転落（国保＋国民年金）', amount: Math.floor(num(inp.kokuho)) + NENKIN_1GO, wageRequirementRemoved: false };
}

function householdAt(inp, spouseGross) {
  var selfGross = num(inp.selfIncome);
  var selfSoc = Math.floor(selfGross * num(inp.selfSocRate) / 100);
  var selfIncomeTotal = salaryIncome(selfGross);
  var sGross = num(spouseGross);
  var sIncome = salaryIncome(sGross);
  var soc = spouseSocial(inp, sGross);
  var sp = personTax(sGross, soc.amount, 0, 0);
  var dedIT = spouseDeduction(sIncome, selfIncomeTotal, false);
  var dedRes = spouseDeduction(sIncome, selfIncomeTotal, true);
  var self = personTax(selfGross, selfSoc, dedIT, dedRes);
  var selfNet = selfGross - selfSoc - self.incomeTax - self.residentTax;
  var allowance = (num(inp.allowance) > 0 && sGross <= num(inp.allowanceCap)) ? num(inp.allowance) * 12 : 0;
  var spouseNet = sGross - soc.amount - sp.incomeTax - sp.residentTax;
  return {
    spouseGross: sGross, social: soc, spouseIncomeTax: sp.incomeTax, spouseResidentTax: sp.residentTax,
    spouseNet: spouseNet, selfNet: selfNet, selfSocial: selfSoc, selfIncomeTax: self.incomeTax, selfResidentTax: self.residentTax,
    deductionIT: dedIT, deductionRes: dedRes, allowance: allowance, selfTotalIncome: selfIncomeTotal,
    household: selfNet + spouseNet + allowance
  };
}

var COMPARE_POINTS = [1000000, 1290000, 1350000, 1690000, 2100000];

function findZones(inp) {
  var peak = -Infinity, peakAt = 0, lossStart = null, recovery = null, minAt = null;
  for (var g = 0; g <= 3000000; g += 10000) {
    var h = householdAt(inp, g).household;
    if (h >= peak) {
      if (lossStart !== null && recovery === null && h >= peak) recovery = g;
      if (lossStart === null) { peak = h; peakAt = g; }
    } else if (lossStart === null) { lossStart = g; }
  }
  return { peakAt: peakAt, peak: peak, lossStart: lossStart, recovery: recovery };
}

function compute(raw) {
  var inp = {};
  Object.keys(DEFAULTS).forEach(function (k) { inp[k] = raw && raw[k] !== undefined && raw[k] !== '' ? raw[k] : DEFAULTS[k]; });
  var r = householdAt(inp, inp.spouseIncome);
  var table = COMPARE_POINTS.map(function (g) { var x = householdAt(inp, g); return { gross: g, household: x.household, spouseNet: x.spouseNet, status: x.social.label }; });
  var zones = findZones(inp);
  var g = r.spouseGross;
  var alerts = [];
  if (r.social.status === 'employer' && g < 1300000)
    alerts.push({ id: 'wall106', text: '2026年10月の賃金要件撤廃で、年収' + Math.round(g) + '円でも週20時間以上×51人以上×非学生なら勤務先の社会保険（約' + r.social.amount + '円）に加入します。' });
  if (r.social.status === 'no1')
    alerts.push({ id: 'wall130', text: '130万円以上で第3号から外れ、国保＋国民年金（' + r.social.amount + '円）を自己負担します。働き損ゾーンの可能性があります。' });
  if (num(inp.allowance) > 0 && g > num(inp.allowanceCap))
    alerts.push({ id: 'allowance', text: '配偶者年収が手当の支給上限（' + num(inp.allowanceCap) + '円）を超え、年間' + num(inp.allowance) * 12 + '円の配偶者手当が消滅します。' });
  alerts.push({ id: 'newlines', text: '令和8年分の新ライン: 配偶者控除136万円、配偶者特別控除満額169万円、所得税非課税178万円、控除消失207万円（住民税非課税は119万円）。' });
  if (r.selfTotalIncome > 10000000)
    alerts.push({ id: 'self1000', text: '本人の合計所得が1,000万円を超えるため、配偶者（特別）控除は0円です。' });
  return { input: inp, result: r, table: table, zones: zones, alerts: alerts };
}

function checklistText() {
  return ['【勤務先・配偶者会社への確認チェックリスト】',
    '□ 勤務先の厚生年金被保険者数は51人以上か（特定適用事業所）',
    '□ 週の所定労働時間は何時間か（20時間以上で社保加入対象）',
    '□ 学生扱い（昼間学生）に該当するか',
    '□ 保険料調整制度（事業主による保険料の一部負担）の有無',
    '□ 本人側: 配偶者手当の支給基準（年収上限・1円超過で全額消滅か）',
    '□ 労働条件通知書の見込み年収で130万円未満判定が可能か',
    '※参考目安（2026年12月時点・令和8年度改正基準）。最終判断は勤務先・自治体・年金事務所で確認'].join('\n');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { compute: compute, householdAt: householdAt, salaryIncome: salaryIncome, spouseDeduction: spouseDeduction, checklistText: checklistText, DEFAULTS: DEFAULTS, STORAGE_KEY: STORAGE_KEY };
}

if (typeof document !== 'undefined') {
  (function () {
    var FIELDS = Object.keys(DEFAULTS);
    function $(id) { return document.getElementById(id); }
    function yen(n) { return Math.round(n).toLocaleString('ja-JP') + '円'; }
    function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function read() { var o = {}; FIELDS.forEach(function (k) { var el = $(k); if (el) o[k] = el.value; }); return o; }
    function write(o) { FIELDS.forEach(function (k) { var el = $(k); if (el && o[k] !== undefined) el.value = o[k]; }); var s = $('spouseSlider'); if (s) s.value = o.spouseIncome; }
    function save(o) { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(o)); } catch (e) {} }
    function load() { try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) { return null; } }
    function render() {
      var inp = read(); save(inp);
      var c = compute(inp), r = c.result;
      $('summary').innerHTML = '<span class="badge st-' + r.social.status + '">' + esc(r.social.label) + '</span>' +
        '<p>配偶者手取り <strong>' + yen(r.spouseNet) + '</strong>（社保 ' + yen(r.social.amount) + '／所得税 ' + yen(r.spouseIncomeTax) + '／住民税 ' + yen(r.spouseResidentTax) + '）</p>' +
        '<p>本人手取り ' + yen(r.selfNet) + '（配偶者（特別）控除 所得税' + yen(r.deductionIT) + '・住民税' + yen(r.deductionRes) + '）＋ 配偶者手当 ' + yen(r.allowance) + '</p>' +
        '<p class="total">世帯合算手取り <strong>' + yen(r.household) + '</strong></p>';
      $('compare').innerHTML = '<tr><th>配偶者年収</th><th>社保区分</th><th>世帯手取り</th></tr>' + c.table.map(function (t) {
        var loss = c.zones.lossStart !== null && t.gross >= c.zones.lossStart && (c.zones.recovery === null || t.gross < c.zones.recovery);
        return '<tr class="' + (loss ? 'loss' : '') + '"><td>' + (t.gross / 10000) + '万円</td><td>' + esc(t.status) + '</td><td>' + yen(t.household) + (loss ? ' ⚠働き損' : '') + '</td></tr>';
      }).join('');
      $('zone').textContent = c.zones.lossStart === null ? '働き損ゾーンは検出されませんでした。' :
        '働き損ゾーン開始: 約' + (c.zones.lossStart / 10000) + '万円 ／ 回復ライン: ' + (c.zones.recovery ? '約' + (c.zones.recovery / 10000) + '万円' : '300万円までに回復せず');
      $('alerts').innerHTML = c.alerts.map(function (a) { return '<li>' + esc(a.text) + '</li>'; }).join('');
      $('checklist').value = checklistText();
    }
    document.addEventListener('DOMContentLoaded', function () {
      write(load() || DEFAULTS);
      $('spouseSlider').addEventListener('input', function () { $('spouseIncome').value = this.value; render(); });
      $('spouseIncome').addEventListener('input', function () { $('spouseSlider').value = this.value; });
      document.addEventListener('input', render); document.addEventListener('change', render);
      $('copy').addEventListener('click', function () { var t = $('checklist'); t.select(); try { navigator.clipboard.writeText(t.value); } catch (e) { document.execCommand('copy'); } $('copy').textContent = 'コピーしました'; });
      $('reset').addEventListener('click', function () { try { localStorage.removeItem(STORAGE_KEY); } catch (e) {} write(DEFAULTS); render(); });
      render();
    });
  })();
}
