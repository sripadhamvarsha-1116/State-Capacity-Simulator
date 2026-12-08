export const housePlacements: ReadonlyArray<readonly [number, number, number, number]> = [
  [-24,-20,0.68,0],[-16,-20,0.72,Math.PI/2],[-8,-20,0.72,0],[8,-20,0.72,Math.PI],[16,-20,0.72,-Math.PI/2],[24,-20,0.68,Math.PI],
  [-24,-12,0.72,Math.PI/2],[-16,-12,0.76,0],[-8,-12,0.78,Math.PI/2],[8,-12,0.78,-Math.PI/2],[16,-12,0.76,Math.PI],[24,-12,0.72,-Math.PI/2],
  [-24,-4,0.74,0],[-16,-4,0.82,Math.PI/2],[16,-4,0.82,-Math.PI/2],[24,-4,0.74,Math.PI],
  [-24,4,0.74,Math.PI],[-16,4,0.82,-Math.PI/2],[16,4,0.82,Math.PI/2],[24,4,0.74,0],
  [-24,12,0.72,-Math.PI/2],[-16,12,0.76,Math.PI],[-8,12,0.78,Math.PI/2],[8,12,0.78,-Math.PI/2],[16,12,0.76,0],[24,12,0.72,Math.PI/2],
  [-24,20,0.68,Math.PI],[-16,20,0.72,-Math.PI/2],[16,20,0.72,Math.PI/2],[24,20,0.68,0],
  [-8,-8,0.76,0],[8,-8,0.76,Math.PI],[ -8,8,0.76,Math.PI/2],[8,8,0.76,-Math.PI/2],
  [-31, -20, 0.64, 0], [31, -20, 0.64, Math.PI],
  [-31, -4, 0.68, Math.PI], [31, -4, 0.68, Math.PI],
  [-31, 4, 0.68, 0], [31, 4, 0.68, 0],
  [-31, 20, 0.64, Math.PI], [31, 20, 0.64, 0],
  [-8, 20, 0.72, Math.PI / 2], [8, 20, 0.72, -Math.PI / 2],
]

export const householdPayIntervalMs = 5 * 60 * 1000
const incomes = housePlacements.map((_, index) => 20_000 + ((index * 1373 + 6100) % 80_001))
export const householdPaychecks = incomes.map(income => Math.round(income / 12))
export const initialHouseholdSavings = incomes.map((income, index) =>
  Math.round(income * (3.2 + (index % 5) * 0.7)),
)

export function householdHappiness(index: number, savings: number, taxRate: number, serviceHappiness: number) {
  const wealthFraction = Math.min(1, Math.max(0, (savings - 75_000) / 275_000))
  const taxThreshold = 20 + 20 * wealthFraction
  const baseHappiness = 55 + (index % 4) * 2
  return Math.min(100, Math.max(0, baseHappiness + serviceHappiness - Math.max(0, taxRate - taxThreshold)))
}

export function summarizeCensus(savings: readonly number[], taxRate: number, serviceHappiness: number) {
  let population = 0
  let totalIncome = 0
  let totalSatisfaction = 0
  for (const [index, income] of incomes.entries()) {
    const residents = 2 + (index * 7) % 5
    population += residents
    totalIncome += income
    totalSatisfaction += residents * householdHappiness(index, savings[index], taxRate, serviceHappiness)
  }
  return {
    population,
    averageIncome: Math.round(totalIncome / incomes.length),
    satisfaction: Math.round(totalSatisfaction / population),
  }
}

export function advanceHouseholdPayroll<Account extends { savings: number[]; paychecksReceived: number }>(
  account: Account,
  elapsedMs: number,
) {
  const paychecksDue = Math.floor(elapsedMs / householdPayIntervalMs)
  const pendingPaychecks = paychecksDue - account.paychecksReceived
  if (pendingPaychecks <= 0) return account
  return {
    ...account,
    savings: account.savings.map((balance, index) => balance + householdPaychecks[index] * pendingPaychecks),
    paychecksReceived: paychecksDue,
  }
}

export function projectHouseholdTaxes(
  savings: readonly number[],
  taxRate: number,
  evadingHouseholds: number,
  taxCrisis: boolean,
) {
  const intendedTaxes = incomes.map(income => Math.floor(income * taxRate / 100))
  const intendedTotal = intendedTaxes.reduce((total, amount) => total + amount, 0)
  const evaders = new Set(savings
    .map((balance, index) => ({ balance, index }))
    .filter(({ balance, index }) => balance > 0 && intendedTaxes[index] > 0)
    .sort((a, b) => a.balance - b.balance)
    .slice(0, evadingHouseholds)
    .map(({ index }) => index))
  const collectible = intendedTaxes.map((amount, index) => evaders.has(index) ? 0 : Math.min(amount, savings[index]))
  const collectibleTotal = collectible.reduce((total, amount) => total + amount, 0)
  const limit = taxCrisis ? Math.floor(intendedTotal * 0.6) : intendedTotal
  const collectionShare = collectibleTotal > limit ? limit / collectibleTotal : 1
  const households = savings.map((balance, index) => ({
    savings: balance,
    payment: Math.floor(collectible[index] * collectionShare),
  }))
  const totalPaid = households.reduce((total, household) => total + household.payment, 0)
  const newlyBroke = households.filter(({ savings, payment }) => savings > 0 && savings === payment).length
  return { households, totalPaid, newlyBroke, evaders: evaders.size }
}
