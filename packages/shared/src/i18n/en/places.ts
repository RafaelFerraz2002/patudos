import { type DeepStringify } from '../types.js';
import { type places as ptPlaces } from '../pt-PT/places.js';

export const places: DeepStringify<typeof ptPlaces> = {
  kind: {
    VET: 'Vet',
    SHELTER: 'Shelter',
    KENNEL: 'Municipal kennel',
  },
  guidance: {
    title: 'Take it to a vet to read the microchip',
    why: 'Dogs, cats and ferrets must be microchipped in Portugal. A vet or the municipal kennel reads the chip in a few seconds and contacts the owner through SIAC.',
    whySeenOnStreet:
      'If you can safely pick it up, a vet or the municipal kennel reads its microchip in a few seconds and contacts the owner through SIAC. Dogs, cats and ferrets must be microchipped in Portugal.',
    callFirst: 'Call before you go to check that they are open and can read the microchip.',
    listTitle: 'Nearest places',
    listTitleLastSeen: 'Nearest to where it was last seen',
    listTitleNearYou: 'Nearest to you',
    listTitleSentPoint: 'Nearest to the place you marked',
    showMore: 'Show more places ({{count}})',
    loading: 'Looking for places nearby…',
    offline: 'No connection. The list of places shows up when you are back online.',
    error: 'Could not load the places.',
    retry: 'Try again',
    empty:
      'We found no vets or shelters within {{km}} km. The official collection centre (municipal kennel) of the town council or the parish council can also help.',
    findNearMe: 'Show vets near me',
    locating: 'Getting your location…',
    locationDenied: "We couldn't tell where you are. Check the browser's location permission.",
    call: 'Call',
    callA11y: 'Call {{name}}',
    directions: 'Directions',
    directionsA11y: 'Directions to {{name}}',
    openOrgA11y: "Open {{name}}'s profile",
    openOrgHint: "Opens the organization's profile",
    distance: '{{km}} km',
  },
  hours: {
    days: {
      Mo: 'Mon',
      Tu: 'Tue',
      We: 'Wed',
      Th: 'Thu',
      Fr: 'Fri',
      Sa: 'Sat',
      Su: 'Sun',
      PH: 'Holidays',
    },
    open24h: 'Open 24 hours',
    allDay: '24 hours',
    closed: 'closed',
  },
  attribution: '© OpenStreetMap contributors',
};
