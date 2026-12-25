const nearDuplicate = {
  'on-009@2':
    'ccff026cca1eb40a5d41f72197718d18835df788c9de1a3470dd1fd7f87264fa',
  'on-163@2':
    '1a4e28d5401e700fce9e02343b79c63294b0eb71d584de559ade81d2999c6ff3',
}

const reviewedArtwork = {
  'on-009@2':
    'fd3a400e5a487cb5d11dcfccaa44b514c5ef6c1c0c235f92ba179e5f8562f53a',
  'on-163@2':
    'b5dab1ce237717f7aa89398c1635c0e526ac4543d3821effc13b011563f9943e',
}

// The audit distinguishes a rail warning and a water-over-road warning.
// The exception applies only to the two reviewed revisions and their drawings.
export function reviewedPair(id, digest, art, other, otherDigest, otherArt) {
  return (
    id !== other &&
    Object.hasOwn(nearDuplicate, id) &&
    nearDuplicate[id] === digest &&
    nearDuplicate[other] === otherDigest &&
    reviewedArtwork[id] === art &&
    reviewedArtwork[other] === otherArt
  )
}

export const knownSingletons = new Set([
  'gap-r17-06',
  'sign-a-diagram-showing-an-obstructed-view-from-a-side-road',
  'sign-a-passenger-train-symbol-on-a-direction-board',
  'sign-an-advance-roundabout-map-with-labelled-exits',
  'sign-an-aircraft-symbol-on-a-service-direction-sign',
  'sign-two-lane-arrows-grouped-in-a-yellow-exit-panel',
])
