import { useEffect, useMemo, useRef, useState } from 'react'
import CityMap from './CityMap'
import { advanceHouseholdPayroll, householdPayIntervalMs, initialHouseholdSavings, projectHouseholdTaxes, summarizeCensus } from './householdTaxes'

const icons = [
  'M3 7h18v12H3z M3 10c2 0 3-1 3-3m12 0c0 2 1 3 3 3M3 16c2 0 3 1 3 3m12 0c0-2 1-3 3-3 M12 10v6m2-5h-3a1 1 0 0 0 0 2h2a1 1 0 0 1 0 2h-3',
  'm3 9 9-5 9 5H3m2 2v7m5-7v7m4-7v7m5-7v7M3 20h18',
  'm12 3 8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6z m-3 9 2 2 4-4',
  'M8 5H5v16h14V5h-3 M9 3h6v4H9z M8 11h8m-8 4h8',
]
const policies = [
  { title: 'Revenue generation', label: 'Tax rate', text: 'Fund the state by taxing your population.', color: '#166e60', tint: '#e4f1eb' },
  { title: 'Public provisions', label: 'Public investment', text: 'Invest in schools, infrastructure, and social services.', color: '#a34b26', tint: '#faeadf' },
  { title: 'Enforcement', label: 'Enforcement budget', text: 'Support courts and ensure laws are followed.', color: '#375c88', tint: '#e7eef7' },
  { title: 'Information collection', label: 'Information budget', text: 'Fund censuses and track crime and public needs.', color: '#684f88', tint: '#efe8f7' },
]
const serviceRotations = [
  [
    { id: 'education', label: 'Improve education', cost: 360_000, happiness: 6, compliance: 2 },
    { id: 'roads', label: 'Improve road conditions', cost: 240_000, happiness: 4, compliance: 1 },
    { id: 'healthcare', label: 'Expand a healthcare program', cost: 640_000, happiness: 11, compliance: 4 },
  ],
  [
    { id: 'parks', label: 'Restore neighborhood parks', cost: 200_000, happiness: 3, compliance: 1 },
    { id: 'transit', label: 'Expand public transit', cost: 440_000, happiness: 7, compliance: 3 },
    { id: 'water', label: 'Upgrade the water supply', cost: 720_000, happiness: 13, compliance: 5 },
  ],
  [
    { id: 'library', label: 'Open a public library', cost: 280_000, happiness: 5, compliance: 2 },
    { id: 'drainage', label: 'Improve storm drainage', cost: 520_000, happiness: 9, compliance: 3 },
    { id: 'hospital', label: 'Build a district hospital', cost: 800_000, happiness: 15, compliance: 6 },
  ],
] as const
const serviceOptions = serviceRotations.flat()
type Service = (typeof serviceOptions)[number]
const taxCrisisMessage = 'Frustration is high. Over 80% of households feel negatively and people are finding loopholes to tax collection. You can collect only 60% of intended taxes.'

const initial = [25, 30, 16, 10]
const roundDurationMs = 5 * 60 * 1000
const disasters = [
  { name: 'Tornado', impact: 'Homes across State CapaCity have collapsed.' },
  { name: 'Flood', impact: 'Floodwater has spread across the southern district.' },
  { name: 'Earthquake', impact: 'The ground has cracked across the city.' },
] as const
const serviceRotationMs = 5 * 60 * 1000
const taxCollectionCooldownMs = 10 * 60 * 1000
const initialTaxCollection = {
  total: 0,
  lastAmount: 0,
  availableAt: 0,
  savings: initialHouseholdSavings,
  paychecksReceived: 0,
}
const officersPerHire = 5
const policeHiringCost = 160_000
const censusOfficialCost = 30_000
const dataPerCensusOfficial = 8
const clamp = (n: number, min = 0, max = 100) => Math.min(max, Math.max(min, Math.round(n)))
const formatDollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
}).format
const formatCountdown = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
const getServiceOffers = (elapsedMs: number): readonly Service[] =>
  serviceRotations[Math.floor(elapsedMs / serviceRotationMs) % serviceRotations.length]

function Icon({ path }: { path: string }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
}

function Illustration() {
  return <svg aria-hidden="true" className="absolute right-0 bottom-0 h-full w-[45%] max-md:hidden" viewBox="0 0 460 210" preserveAspectRatio="xMaxYMax meet">
    <defs><pattern id="grid" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M22 0H0V22" fill="none" stroke="#a5c4ad" strokeOpacity=".15" /></pattern></defs>
    <path fill="url(#grid)" d="M0 0h460v210H0z" /><circle cx="308" cy="93" r="67" fill="#e8bc76" /><path d="m0 188 75-63 70 34 68-82 94 79 67-64 86 65v53H0z" fill="#387465" /><path d="m0 210 125-48 61 10 69-47 79 48 65-37 61 30v44z" fill="#255a4e" />
    <g stroke="#e6d7aa" strokeWidth="2" fill="#296052"><path d="m208 138 81-48 81 48z" /><path d="M218 139h142v55H218z" /><path d="M211 194h156v8H211zM203 202h172v9H203z" /><path d="M234 143h11v51h-11zm32 0h11v51h-11zm35 0h11v51h-11zm32 0h11v51h-11z" /><path d="M289 90V49l33 7-33 10" fill="#e6d7aa" /><circle cx="289" cy="119" r="7" /></g>
    <path d="M114 63h20m-10-10v20m269-23h14m-7-7v14M167 96h10m-5-5v10" stroke="#e6d7aa" strokeWidth="1.5" />
  </svg>
}

type CensusField = { label: string; result: string }

type RoundHistory = { score: number; metrics: number[]; spending: number; budgetFunded: boolean }

const capacityScore = (metrics: number[], rebellionPenalty: number, unrestPenalty: number) =>
  clamp(clamp(metrics.reduce((sum, value) => sum + value, 0) / metrics.length - rebellionPenalty) - unrestPenalty)

export default function App() {
  const panel = useRef<HTMLDialogElement>(null)
  const revenuePanel = useRef<HTMLDialogElement>(null)
  const servicesPanel = useRef<HTMLDialogElement>(null)
  const lawPanel = useRef<HTMLDialogElement>(null)
  const dataPanel = useRef<HTMLDialogElement>(null)
  const [censusOfficials, setCensusOfficials] = useState(0)
  const [censusReport, setCensusReport] = useState<CensusField[] | null>(null)
  const [censusMessage, setCensusMessage] = useState('')
  const [policeHires, setPoliceHires] = useState(0)
  const [lawMessage, setLawMessage] = useState('')
  const [fundedServices, setFundedServices] = useState<Service['id'][]>([])
  const [serviceMessage, setServiceMessage] = useState('')
  const [termStartedAt, setTermStartedAt] = useState(Date.now)
  const [termElapsedMs, setTermElapsedMs] = useState(0)
  const [values, setValues] = useState(initial)
  const [history, setHistory] = useState<RoundHistory[]>([])
  const [taxCollection, setTaxCollection] = useState(initialTaxCollection)
  const [remainingSeconds, setRemainingSeconds] = useState(0)
  const [tax, publicSpend, enforcement, info] = values
  const fundedUpgrades = serviceOptions.filter(service => fundedServices.includes(service.id))
  const upgradeCosts = fundedUpgrades.reduce((total, service) => total + service.cost, 0)
  const serviceHappiness = fundedUpgrades.reduce((total, service) => total + service.happiness, 0)
  const complianceBoost = fundedUpgrades.reduce((total, service) => total + service.compliance, 0)
  const policeOfficers = policeHires * officersPerHire
  const policeEvasionReduction = Math.floor(policeOfficers / 10)
  const done = history.length === disasters.length
  const round = Math.min(disasters.length, history.length + 1)
  const roundsDue = Math.floor(termElapsedMs / roundDurationMs)
  const lastDisaster = disasters[history.length - 1]
  const nextDisasterCountdown = formatCountdown(Math.ceil(Math.max(0, round * roundDurationMs - termElapsedMs) / 1000))
  const qualityOfLife = clamp(25 + publicSpend * 1.35 + info * 0.8 - tax * 0.75 + serviceHappiness)
  const unhappyHouseholds = clamp(Math.round((tax / 50) * 9 + Math.max(0, 55 - qualityOfLife) * 0.12 + (qualityOfLife < 45 ? 3 : 0) - serviceHappiness / 4), 0, 15)
  const brokeHouseholds = taxCollection.savings.filter(balance => balance === 0).length
  const unhappyRatio = Math.max(unhappyHouseholds / 15, brokeHouseholds / taxCollection.savings.length)
  const taxCrisis = unhappyRatio > 0.8
  const expectedTaxEvaders = clamp(Math.round(unhappyHouseholds * (tax > 30 ? 0.65 : tax > 20 ? 0.35 : 0.12)) - complianceBoost - policeEvasionReduction, 0, 15)
  const revoltRisk = clamp(Math.round(unhappyRatio * 62 + Math.max(0, tax - 35) * 1.8))
  const taxPlan = useMemo(
    () => projectHouseholdTaxes(taxCollection.savings, tax, expectedTaxEvaders, taxCrisis),
    [taxCollection.savings, tax, expectedTaxEvaders, taxCrisis],
  )
  const taxEvaders = taxPlan.evaders
  const revenue = taxPlan.totalPaid
  const spend = publicSpend + enforcement + info
  const balance = revenue - spend
  const committedSpending = history.reduce((total, entry) => total + entry.spending, 0)
  const stateFunds = taxCollection.total - committedSpending - upgradeCosts - policeHires * policeHiringCost - censusOfficials * censusOfficialCost
  const canCommitRound = balance >= 0 && stateFunds >= spend
  const rebellionPenalty = Math.max(0, tax - 30) * 2
  const lawCapacityFromHires = policeHires * 4
  const dataCapacityFromHires = censusOfficials * dataPerCensusOfficial
  const metrics = useMemo(() => [
    clamp(revenue * 0.83),
    clamp(publicSpend * 1.9 + serviceHappiness),
    clamp(enforcement * 3.4 + info * 0.4 + lawCapacityFromHires),
    clamp(info * 5.1 + dataCapacityFromHires),
  ], [revenue, publicSpend, serviceHappiness, enforcement, info, lawCapacityFromHires, dataCapacityFromHires])
  const unrestCapacityPenalty = clamp(Math.round(unhappyRatio * 18 + taxEvaders * 0.35), 0, 30)
  const score = capacityScore(metrics, rebellionPenalty, unrestCapacityPenalty)
  const finalScore = Math.round(history.reduce((total, entry) => total + entry.score, 0) / disasters.length)
  const shown = done ? history[history.length - 1].metrics : metrics
  const crisis = unhappyHouseholds > 7 || taxCrisis

  useEffect(() => {
    if (done) return
    const timer = window.setInterval(() => {
      const elapsedMs = Math.min(disasters.length * roundDurationMs, Math.max(0, Date.now() - termStartedAt))
      setTermElapsedMs(elapsedMs)
    }, 250)
    return () => window.clearInterval(timer)
  }, [termStartedAt, done])

  useEffect(() => {
    if (done || history.length >= roundsDue) return
    const roundMetrics = canCommitRound ? metrics : [metrics[0], clamp(serviceHappiness), clamp(lawCapacityFromHires), clamp(dataCapacityFromHires)]
    const result = {
      metrics: roundMetrics,
      score: capacityScore(roundMetrics, rebellionPenalty, unrestCapacityPenalty),
      spending: canCommitRound ? spend : 0,
      budgetFunded: canCommitRound,
    }
    setHistory(current => current.length === history.length ? [...current, result] : current)
  }, [roundsDue, done, history.length, canCommitRound, metrics, serviceHappiness, lawCapacityFromHires, dataCapacityFromHires, rebellionPenalty, unrestCapacityPenalty, spend])

  const paychecksDue = Math.floor(termElapsedMs / householdPayIntervalMs)
  useEffect(() => {
    if (done || paychecksDue <= taxCollection.paychecksReceived) return
    setTaxCollection(current => advanceHouseholdPayroll(current, paychecksDue * householdPayIntervalMs))
  }, [done, paychecksDue, taxCollection.paychecksReceived])

  useEffect(() => {
    if (!taxCollection.availableAt || done) return
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((taxCollection.availableAt - Date.now()) / 1000))
      setRemainingSeconds(remaining)
      if (remaining === 0) window.clearInterval(timer)
    }, 250)
    return () => window.clearInterval(timer)
  }, [taxCollection.availableAt, done])

  const collectTaxes = () => {
    const now = Date.now()
    if (done || now < taxCollection.availableAt || taxPlan.totalPaid === 0) return
    setTaxCollection(current => now < current.availableAt ? current : {
      ...current,
      total: current.total + revenue,
      lastAmount: revenue,
      availableAt: now + taxCollectionCooldownMs,
      savings: current.savings.map((balance, index) => balance - taxPlan.households[index].payment),
    })
    setRemainingSeconds(taxCollectionCooldownMs / 1000)
  }
  const paydayCountdown = formatCountdown(Math.ceil((householdPayIntervalMs - termElapsedMs % householdPayIntervalMs) / 1000))
  const serviceCountdown = formatCountdown(Math.ceil((serviceRotationMs - termElapsedMs % serviceRotationMs) / 1000))

  const fundService = (service: Service) => {
    if (done || fundedServices.includes(service.id)) return
    const elapsed = Math.max(0, Date.now() - termStartedAt)
    if (!getServiceOffers(elapsed).includes(service)) {
      setTermElapsedMs(elapsed)
      setServiceMessage('Service offers have rotated. Choose an available project.')
      return
    }
    if (stateFunds < service.cost) {
      setServiceMessage(`You must increase taxes to carry out this action. It costs ${formatDollars(service.cost)} and the treasury has ${formatDollars(stateFunds)}.`)
      return
    }
    setFundedServices(current => current.includes(service.id) ? current : [...current, service.id])
    setServiceMessage('Upgrade funded. Household happiness and willingness to pay taxes increased.')
  }

  const hirePolice = () => {
    if (done) return
    if (stateFunds < policeHiringCost) {
      setLawMessage(`You need ${formatDollars(policeHiringCost)} in the treasury to hire officers.`)
      return
    }
    setPoliceHires(current => current + 1)
    setLawMessage(`Hired ${officersPerHire} officers for ${formatDollars(policeHiringCost)}.`)
  }

  const collectCensus = () => {
    const census = summarizeCensus(taxCollection.savings, tax, serviceHappiness)
    const access = ((done ? finalScore : score) + shown[3]) / 2
    const fields = [
      { label: 'Population size', value: `${census.population.toLocaleString()} residents`, required: 30 },
      { label: 'Average annual household income', value: formatDollars(census.averageIncome), required: 55 },
      { label: 'Satisfaction with the current administration', value: `${census.satisfaction}%`, required: 65 },
    ]
    setCensusReport(fields.map(({ label, value, required }) => ({
      label,
      result: access < required - 15
        ? 'We were unable to find this data.'
        : access < required
          ? 'Sorry, citizens declined to share this information.'
          : value,
    })))
  }

  const hireCensusOfficial = () => {
    if (done) return
    if (stateFunds < censusOfficialCost) {
      setCensusMessage(`You need ${formatDollars(censusOfficialCost)} in the treasury to hire a census official.`)
      return
    }
    setCensusOfficials(current => current + 1)
    setCensusMessage('Census official hired. Collect a new census for an updated report.')
  }

  const restartTerm = () => {
    setHistory([])
    setValues(initial)
    setFundedServices([])
    setServiceMessage('')
    setPoliceHires(0)
    setLawMessage('')
    setCensusOfficials(0)
    setCensusReport(null)
    setCensusMessage('')
    setTaxCollection(initialTaxCollection)
    setRemainingSeconds(0)
    setTermStartedAt(Date.now())
    setTermElapsedMs(0)
  }

  return <div className="flex h-dvh flex-col overflow-hidden bg-[#202820] bg-[radial-gradient(ellipse_at_top,#364333_0%,#202820_65%)] text-[#192c26]">
    <header aria-label="Statecraft game HUD" className="relative z-10 shrink-0 border-b-4 border-[#11150f] bg-linear-to-b from-[#49523a] to-[#282e22] shadow-[inset_0_1px_#7c8660,0_5px_14px_#0006]">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2 sm:px-5">
        <div className="order-1 flex items-center gap-2.5"><span className="grid size-11 shrink-0 place-items-center rounded-[9px] border-2 border-[#17170e] bg-linear-to-b from-[#ffdf77] to-[#bf7e24] text-[#46280b] shadow-[inset_0_2px_#fff0b1,0_2px_#12150e]"><Icon path="m3 7 5 4 4-7 4 7 5-4-2 11H5zM6 21h12" /></span><div><h1 className="font-game text-lg leading-tight text-[#ffebba] [text-shadow:0_2px_#13150e]">Statecraft</h1><p className="text-sm font-bold text-[#e6eed8]">{done ? `Final score · ${finalScore}/100` : `Round ${round} / ${disasters.length} · ${nextDisasterCountdown}`}</p></div></div>
        <div className="order-3 grid w-full grid-cols-2 gap-2 sm:grid-cols-5 lg:order-2 lg:w-auto lg:flex-1">
          {[
            { label: 'Revenue', value: formatDollars(stateFunds), color: '#ffd465', path: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18zm0 4v10m2-8h-3a1.5 1.5 0 0 0 0 3h2a1.5 1.5 0 0 1 0 3h-3' },
            ...['Services', 'Law Enforcement', 'Data'].map((label, i) => ({ label, value: shown[i + 1], color: ['#e798ff', '#9ed8ff', '#c8b1ff'][i], path: icons[i + 1] })),
            { label: 'Capacity', value: done ? finalScore : score, color: '#ffe6a6', path: 'm12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z' },
          ].map(stat => <button key={stat.label} type="button" aria-haspopup="dialog" aria-label={`${stat.label}: ${stat.value}. ${done ? 'View results' : 'Open policy controls'}`} title={done ? 'View results' : 'Open policy controls'} onClick={() => stat.label === 'Services' ? servicesPanel.current?.showModal() : stat.label === 'Revenue' ? revenuePanel.current?.showModal() : stat.label === 'Law Enforcement' ? lawPanel.current?.showModal() : stat.label === 'Data' ? dataPanel.current?.showModal() : panel.current?.showModal()} className="flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-lg border-2 border-[#171c14] bg-linear-to-b from-[#363b2f] to-[#171d16] px-2 text-left shadow-[inset_0_1px_#687157] hover:border-[#a79a69] focus-visible:outline-[#fff4b0]">
            <span className="shrink-0 drop-shadow-[0_2px_1px_#000]" style={{ color: stat.color }}><Icon path={stat.path} /></span><span className="min-w-0"><span className="block text-sm leading-tight text-[#e0e7d5]">{stat.label}</span><span className="block font-game text-sm leading-tight whitespace-nowrap text-white [text-shadow:0_2px_#000]">{stat.value}</span></span>
          </button>)}
        </div>
      </div>
    </header>
    {!done && taxCrisis && <p role="alert" className="shrink-0 border-b border-[#bc7852] bg-[#6f241c] px-4 py-2 text-sm font-semibold text-[#fff3dd]">{taxCrisisMessage}</p>}
    {lastDisaster && <p role="alert" className="shrink-0 border-b border-[#9b7044] bg-[#403125] px-4 py-2 text-sm text-[#fff3dd]">
      <strong>{lastDisaster.name} · Round {history.length} ended.</strong> {lastDisaster.impact}
      {!history[history.length - 1].budgetFunded && ' That round’s budget was unfunded.'}
    </p>}
    <CityMap disasterCount={history.length} taxRate={tax} savings={taxCollection.savings} serviceHappiness={serviceHappiness} />
    <dialog ref={servicesPanel} aria-labelledby="services-heading" onClose={() => setServiceMessage('')} className="fixed inset-x-0 top-3 mx-auto max-h-[calc(100dvh-24px)] w-[calc(100%-24px)] max-w-[560px] overflow-y-auto rounded-xl border-2 border-[#171c14] bg-linear-to-b from-[#49523a] to-[#282e22] text-[#e0e7d5] shadow-[inset_0_1px_#7c8660,0_12px_40px_#0009] backdrop:bg-black/55">
      <div className="p-4 sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="services-heading" className="font-game text-2xl text-[#ffebba]">Public services</h2>
            <p className="mt-1 text-sm">Treasury <strong className="text-[#ffd465]">{formatDollars(stateFunds)}</strong></p>
          </div>
          <button type="button" autoFocus onClick={() => servicesPanel.current?.close()} className="min-h-11 rounded-lg border-2 border-[#674925] bg-[#ffe091] px-4 font-game text-sm text-[#3a280e]">Close ×</button>
        </div>
        {!done && <p className="mb-2 text-sm tabular-nums">New offers in {serviceCountdown}</p>}
        <div className="grid gap-2">
          {getServiceOffers(termElapsedMs).map(service => {
            const funded = fundedServices.includes(service.id)
            return <button key={service.id} type="button" disabled={done || funded} onClick={() => fundService(service)} className="flex min-h-12 items-center justify-between gap-3 rounded-lg border-2 border-[#171c14] bg-linear-to-b from-[#363b2f] to-[#171d16] px-3 py-2 text-left shadow-[inset_0_1px_#687157] hover:border-[#a79a69] disabled:opacity-65">
              <span>
                <span className="block font-semibold">{service.label}</span>
                <span className="block text-xs text-[#c4cbb7]">+{service.happiness} happiness · up to {service.compliance} fewer tax evaders</span>
              </span>
              <span className="shrink-0 font-game text-[#ffd465]">{funded ? 'Funded' : formatDollars(service.cost)}</span>
            </button>
          })}
        </div>
        <p role="status" className="mt-3 text-sm text-[#ffebba]">{serviceMessage}</p>
      </div>
    </dialog>
    <dialog ref={lawPanel} aria-labelledby="law-heading" onClose={() => setLawMessage('')} className="fixed inset-x-0 top-3 mx-auto max-h-[calc(100dvh-24px)] w-[calc(100%-24px)] max-w-[560px] overflow-y-auto rounded-xl border-2 border-[#171c14] bg-linear-to-b from-[#49523a] to-[#282e22] text-[#e0e7d5] shadow-[inset_0_1px_#7c8660,0_12px_40px_#0009] backdrop:bg-black/55">
      <div className="p-4 sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="law-heading" className="font-game text-2xl text-[#ffebba]">Law enforcement</h2>
            <p className="mt-1 text-sm">Treasury <strong className="text-[#ffd465]">{formatDollars(stateFunds)}</strong></p>
          </div>
          <button type="button" autoFocus onClick={() => lawPanel.current?.close()} className="min-h-11 rounded-lg border-2 border-[#674925] bg-[#ffe091] px-4 font-game text-sm text-[#3a280e]">Close ×</button>
        </div>
        <p className="text-sm"><strong className="text-[#ffebba]">{policeOfficers}</strong> police officers hired this term</p>
        <p className="mt-1 text-sm">Each hire strengthens state capacity. Every 10 officers reduce tax evasion by one household.</p>
        <button type="button" disabled={done} onClick={hirePolice} className="mt-4 flex min-h-12 w-full items-center justify-between gap-3 rounded-lg border-2 border-[#171c14] bg-linear-to-b from-[#363b2f] to-[#171d16] px-3 py-2 text-left shadow-[inset_0_1px_#687157] hover:border-[#a79a69] disabled:opacity-65">
          <span className="font-semibold">Hire {officersPerHire} police officers</span>
          <span className="shrink-0 font-game text-[#ffd465]">{formatDollars(policeHiringCost)}</span>
        </button>
        <p role="status" className="mt-3 text-sm text-[#ffebba]">{lawMessage}</p>
      </div>
    </dialog>
    <dialog ref={dataPanel} aria-labelledby="data-heading" onClose={() => setCensusMessage('')} className="fixed inset-x-0 top-3 mx-auto max-h-[calc(100dvh-24px)] w-[calc(100%-24px)] max-w-[560px] overflow-y-auto rounded-xl border-2 border-[#171c14] bg-linear-to-b from-[#49523a] to-[#282e22] text-[#e0e7d5] shadow-[inset_0_1px_#7c8660,0_12px_40px_#0009] backdrop:bg-black/55">
      <div className="p-4 sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="data-heading" className="font-game text-2xl text-[#ffebba]">Census office</h2>
            <p className="mt-1 text-sm">Treasury <strong className="text-[#ffd465]">{formatDollars(stateFunds)}</strong></p>
          </div>
          <button type="button" autoFocus onClick={() => dataPanel.current?.close()} className="min-h-11 rounded-lg border-2 border-[#674925] bg-[#ffe091] px-4 font-game text-sm text-[#3a280e]">Close ×</button>
        </div>
        <p className="text-sm"><strong className="text-[#ffebba]">{censusOfficials}</strong> census officials hired this term · Data score {shown[3]}/100</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={collectCensus} className="min-h-11 rounded-lg border-2 border-[#674925] bg-[#ffe091] px-4 font-game text-sm text-[#3a280e]">Collect a census</button>
          <button type="button" disabled={done} onClick={hireCensusOfficial} className="min-h-11 rounded-lg border-2 border-[#171c14] bg-linear-to-b from-[#363b2f] to-[#171d16] px-3 py-2 text-left text-sm shadow-[inset_0_1px_#687157] hover:border-[#a79a69] disabled:opacity-65">
            Hire a census official <span className="ml-2 font-game text-[#ffd465]">{formatDollars(censusOfficialCost)}</span>
          </button>
        </div>
        <p role="status" className="mt-3 text-sm text-[#ffebba]">{censusMessage}</p>
        {censusReport && <section aria-labelledby="census-report-heading" aria-live="polite" className="mt-4 rounded-lg border-2 border-[#171c14] bg-[#282e22] p-4">
          <h3 id="census-report-heading" className="font-game text-lg text-[#ffebba]">Census report</h3>
          <dl className="mt-2 divide-y divide-[#687157]">
            {censusReport.map(({ label, result }) => <div key={label} className="py-2">
              <dt className="text-sm font-semibold">{label}</dt>
              <dd className="mt-0.5 text-sm text-[#ffebba]">{result}</dd>
            </div>)}
          </dl>
        </section>}
      </div>
    </dialog>
    <dialog ref={panel} aria-label={done ? 'Term results' : 'Governance policies'} className="fixed inset-x-0 top-3 mx-auto max-h-[calc(100dvh-24px)] w-[calc(100%-24px)] max-w-[1000px] overflow-y-auto rounded-xl border-2 border-[#272111] bg-[#f6edda] text-[#192c26] shadow-[0_12px_40px_#0009] backdrop:bg-black/55">
      <main className="mx-auto px-4 pt-4 pb-5 sm:px-6">
        <div className="mb-3 flex justify-end"><button type="button" autoFocus onClick={() => panel.current?.close()} className="min-h-11 rounded-lg border-2 border-[#674925] bg-[#ffe091] px-4 font-game text-sm text-[#3a280e]">Close <span aria-hidden="true">×</span></button></div>
        <section className="relative isolate overflow-hidden rounded-2xl bg-[#184a3e] px-6 py-7 text-[#fffdf3] sm:px-9 sm:py-8">
          <Illustration /><div className="relative max-w-[570px] md:max-w-[56%]"><p className="text-sm font-bold tracking-[.16em] text-[#f0ce91] uppercase">The ruler’s desk</p>
            <h1 className="mt-2 font-display text-4xl leading-[1.08] sm:text-5xl">{done ? 'Your term in review' : 'Build a stronger state.'}</h1>
            <p className="mt-3 max-w-[480px] text-sm leading-relaxed text-[#e1eee5] sm:text-base">{done ? 'Your final score averages the state capacity you achieved across all three rounds.' : 'You’ve inherited a small nation. Balance the books and build state capacity over three rounds.'}</p></div>
        </section>
        <nav aria-label="Term progress" className="my-5 grid grid-cols-3 gap-2 sm:gap-4">
          {[1, 2, 3].map(n => <div key={n} aria-current={!done && round === n ? 'step' : undefined} className={`flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border px-2 py-2.5 text-sm sm:px-4 ${!done && round === n ? 'border-[#43826e] bg-[#e5efe7]' : 'border-[#dedfd5] bg-[#fbfaf6]'}`}><span className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold ${n <= round ? 'bg-[#205849] text-white' : 'bg-[#e9ebe2] text-[#46584d]'}`}>{n <= history.length ? '✓' : n}</span><strong>Round {n}</strong><span className="ml-auto text-[#4b6054]">{n <= history.length ? `${history[n - 1].score} / 100` : n === round ? 'In progress' : 'Upcoming'}</span></div>)}
        </nav>
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
          <section aria-labelledby="policy-heading">
            <h2 id="policy-heading" className="font-display text-[29px] leading-tight">{done ? 'Final round policies' : 'Set your policies'}</h2>
            <p className="mt-1 mb-4 text-sm text-[#4f6157]">{done ? 'These were your allocations when the term ended.' : 'Adjust your allocations and see the projected impact before you commit.'}</p>
            <div className="grid gap-3 sm:grid-cols-2">{policies.map((p, i) => <article key={p.title} className="rounded-xl border border-[#dbdfd5] bg-[#fffefa] p-4 shadow-[0_2px_3px_#263f2c08]">
              <div className="flex items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-lg" style={{ color: p.color, background: p.tint }}><Icon path={icons[i]} /></span><h3 className="font-semibold">{p.title}</h3></div>
              <p className="mt-2 text-sm leading-snug text-[#4f6157]">{p.text}</p>
              <label className="mt-4 flex items-center justify-between gap-2 text-sm font-semibold" htmlFor={`policy-${i}`}><span>{p.label}</span><span className="rounded-md px-2 py-1 tabular-nums" style={{ background: p.tint, color: p.color }}>{i === 0 ? `${values[i]}%` : formatDollars(values[i])}</span></label>
              <input id={`policy-${i}`} type="range" min={0} max={[50, 60, 40, 30][i]} value={values[i]} aria-valuetext={i === 0 ? `${values[i]}%` : formatDollars(values[i])} disabled={done} onChange={e => setValues(values.map((v, j) => i === j ? Number(e.target.value) : v))} className="block h-11 w-full cursor-pointer disabled:cursor-default" style={{ accentColor: p.color }} />
            </article>)}</div>
          </section>
          <aside className="rounded-xl border border-[#dbdfd5] bg-[#fffefa] p-5 shadow-[0_2px_3px_#263f2c08]">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-2xl">{done ? 'Final score' : 'Round outlook'}</h2><span className="rounded-full bg-[#edf2e8] px-2.5 py-1 text-xs font-bold tracking-wide text-[#315c4e] uppercase">{done ? 'Complete' : 'Live forecast'}</span></div>
            <dl className="mt-4 grid grid-cols-2 gap-x-2 gap-y-2 text-sm tabular-nums"><dt>Tax revenue</dt><dd className="text-right font-semibold">{done ? '—' : formatDollars(revenue)}</dd><dt>Total spending</dt><dd className="text-right font-semibold">{formatDollars(spend)}</dd>
              {!done && <><dt className="border-t border-[#e0e3db] pt-2 font-bold">Budget balance</dt><dd className={`border-t border-[#e0e3db] pt-2 text-right font-bold ${balance < 0 ? 'text-[#a03127]' : 'text-[#14604e]'}`}>{balance > 0 ? '+' : ''}{formatDollars(balance)}</dd></>}</dl>
            {!done && <p className="mt-2 text-sm leading-snug text-[#4f6157]" role="status">{balance < 0 ? 'Budget deficit: raise revenue or cut spending to continue.' : stateFunds < spend ? 'Collect taxes to fund this round’s budget.' : 'Your budget is funded.'}{rebellionPenalty > 0 && ` Taxes above 30% carry a ${rebellionPenalty}-point rebellion penalty.`}</p>}
            <div className="mt-4 border-t border-[#e0e3db] pt-3"><div className="flex items-baseline justify-between gap-2"><h3 className="text-sm font-bold">State capacity</h3><span className="font-display text-2xl text-[#205849]">{done ? finalScore : score}<span className="ml-1 font-sans text-sm text-[#4f6157]">/ 100</span></span></div>
              <div className="mt-2 grid grid-cols-4 gap-1.5" aria-label={done ? 'Final-round pillar scores' : 'Projected pillar scores'}>{['Revenue', 'Services', 'Law', 'Data'].map((label, i) => <div key={label} className="text-center text-xs font-semibold text-[#41564b]"><div className="mb-1 rounded bg-[#f1f3ed] py-1 text-sm font-bold" style={{ color: policies[i].color }}>{shown[i]}</div>{label}</div>)}</div></div>
            {done ? <button type="button" onClick={restartTerm} className="mt-4 flex min-h-11 w-full items-center justify-between rounded-lg border-2 border-[#674925] bg-linear-to-b from-[#ffe17b] to-[#e5a52e] px-4 font-game text-sm text-[#362009] hover:brightness-105 disabled:cursor-not-allowed disabled:border-[#b2b7a9] disabled:bg-none disabled:bg-[#e2e6dd] disabled:text-[#4f6157]"><span>Start a new term</span><span aria-hidden="true">→</span></button>
              : <p className="mt-4 text-sm font-semibold text-[#4f6157]">Next disaster in {nextDisasterCountdown}. The round ends when it strikes.</p>}
          </aside>
        </div>
        <footer className="mt-5 flex flex-wrap justify-between gap-2 border-t border-[#dbdfd5] pt-3 text-sm text-[#4f6157]"><span>Statecraft · A three-round governance simulation</span><span>Progress is kept for this session only.</span></footer>
      </main>
    </dialog>
    <dialog ref={revenuePanel} aria-label="Revenue policy" className="fixed inset-x-0 top-3 mx-auto max-h-[calc(100dvh-24px)] w-[calc(100%-24px)] max-w-[640px] overflow-y-auto rounded-xl border-2 border-[#272111] bg-[#f6edda] text-[#192c26] shadow-[0_12px_40px_#0009] backdrop:bg-black/55">
      <main className="p-4 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-[9px] border-2 border-[#17170e] bg-linear-to-b from-[#ffdf77] to-[#bf7e24] text-[#46280b] shadow-[inset_0_2px_#fff0b1,0_2px_#12150e]"><Icon path={icons[0]} /></span>
            <div><p className="text-xs font-bold tracking-[.16em] text-[#a34b26] uppercase">The treasury</p><h2 className="font-game text-2xl text-[#31523f]">Revenue policy</h2></div>
          </div>
          <button type="button" autoFocus onClick={() => revenuePanel.current?.close()} className="min-h-11 rounded-lg border-2 border-[#674925] bg-[#ffe091] px-4 font-game text-sm text-[#3a280e]">Close ×</button>
        </div>

        <section className="rounded-xl border-2 border-[#171c14] bg-linear-to-b from-[#49523a] to-[#282e22] px-5 py-6 text-[#f3eed8] shadow-[inset_0_1px_#7c8660,0_5px_14px_#0005] sm:px-7">
          <div className="flex items-end justify-between gap-4">
            <div><p className="text-sm font-bold text-[#dfe7d1]">People’s tax rate</p><p className="mt-1 text-xs text-[#c4cbb7]">Set the share of household income charged per collection.</p></div>
            <output htmlFor="tax-rate" className="font-game text-5xl leading-none text-[#ffd465] [text-shadow:0_3px_#11150e]">{tax}<span className="ml-1 font-sans text-xl">%</span></output>
          </div>
          <input
            id="tax-rate"
            type="range"
            min={0}
            max={50}
            value={tax}
            disabled={done}
            onChange={(event) => setValues(values.map((value, index) => index === 0 ? Number(event.target.value) : value))}
            className="mt-7 block h-12 w-full cursor-pointer accent-[#ffd465] disabled:cursor-default"
          />
          <div className="mt-1 flex justify-between text-xs font-bold text-[#c4cbb7]"><span>0%</span><span>25%</span><span>50%</span></div>
        </section>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dbdfd5] bg-[#fffefa] p-4">
          <div>
            {!done && <p className="text-sm font-semibold">{formatDollars(revenue)} in projected tax revenue</p>}
            <p className="text-sm text-[#4f6157]" role="status">{taxCollection.availableAt > 0 ? `Last collection added ${formatDollars(taxCollection.lastAmount)} to the treasury.` : 'Collected taxes are deducted from household savings.'}</p>
          </div>
          <button type="button" onClick={collectTaxes} disabled={done || remainingSeconds > 0 || taxPlan.totalPaid === 0} className="min-h-11 rounded-lg border-2 border-[#674925] bg-linear-to-b from-[#ffe17b] to-[#e5a52e] px-4 font-game text-sm text-[#362009] hover:brightness-105 disabled:cursor-not-allowed disabled:border-[#b2b7a9] disabled:bg-none disabled:bg-[#e2e6dd] disabled:text-[#4f6157]">
            {done ? 'Term complete' : remainingSeconds > 0 ? `Collect again in ${formatCountdown(remainingSeconds)}` : taxPlan.totalPaid === 0 ? 'No taxes to collect' : 'Collect taxes'}
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[#dbdfd5] bg-[#fffefa] p-4"><p className="text-xs font-bold uppercase text-[#4f6157]">Available funds</p><p className="mt-1 font-game text-2xl text-[#166e60]">{formatDollars(stateFunds)}</p><p className="mt-1 text-xs text-[#4f6157]">{formatDollars(taxCollection.total)} collected this term</p></div>
          <div className="rounded-xl border border-[#dbdfd5] bg-[#fffefa] p-4"><p className="text-xs font-bold uppercase text-[#4f6157]">Tax evaders</p><p className="mt-1 font-game text-2xl text-[#a34b26]">{taxEvaders} households</p></div>
          <div className="rounded-xl border border-[#dbdfd5] bg-[#fffefa] p-4"><p className="text-xs font-bold uppercase text-[#4f6157]">Revolt risk</p><p className="mt-1 font-game text-2xl text-[#375c88]">{revoltRisk}%</p></div>
        </div>

        {!done && <p className="mt-3 text-sm text-[#4f6157]">Next household payday in {paydayCountdown}.</p>}
        {!done && (taxPlan.newlyBroke > 0 || brokeHouseholds > 0) && <p role="status" className="mt-3 rounded-lg border border-[#a03127] bg-[#fde9df] p-3 text-sm font-semibold text-[#6f241c]">
          {brokeHouseholds > 0 && `${brokeHouseholds} of ${taxCollection.savings.length} households have no savings. `}
          {taxPlan.newlyBroke > 0 && `This collection would exhaust the savings of ${taxPlan.newlyBroke} households.`}
        </p>}
        {crisis && <div className="mt-4 rounded-xl border-2 border-[#a03127] bg-[#fde9df] p-4 text-[#6f241c]" role="alert"><p className="font-game text-lg">Civil unrest warning</p><p className="mt-1 text-sm leading-relaxed">{taxCrisis ? taxCrisisMessage : 'More than half of households are unhappy. Villagers are finding loopholes to evade taxes and are threatening revolt.'}</p></div>}

        <p className="mt-4 rounded-lg border border-[#dedfd5] bg-[#edf2e8] px-4 py-3 text-sm leading-relaxed text-[#31523f]" role="status">
          {tax > 30 ? `Tax pressure is high. This rate adds a ${rebellionPenalty}-point rebellion penalty.` : tax === 30 ? 'Tax pressure is moderate. Keeping the rate at 30% avoids an added rebellion penalty.' : 'Tax pressure is low. Your population is likely to remain more stable.'}
        </p>
      </main>
    </dialog>
  </div>
}
