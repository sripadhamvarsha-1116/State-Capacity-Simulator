export type CitySceneController = {
  clearHouseHover: () => void
  hoverHouseAt: (clientX: number, clientY: number) => void
  setZoom: (zoom: number) => void
  setDisaster: (destroyed: boolean, flooded: boolean, cracked: boolean) => void
  setServiceHappiness: (bonus: number) => void
  setEconomy: (taxRate: number, savings: readonly number[]) => void
  panByPixels: (deltaX: number, deltaY: number, viewportWidth: number, viewportHeight: number) => void
  setServices: (ids: readonly string[]) => void
  setStaff: (policeOfficers: number, censusOfficials: number) => void
  dispose: () => void
}

export function setupCityScene(
  viewport: HTMLElement,
  canvas: HTMLCanvasElement,
  onFirstRender?: () => void,
): Promise<CitySceneController | null>
