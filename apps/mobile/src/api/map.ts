import { type MapQuery, mapResponseSchema } from '@patudos/shared';
import { fetchMaybeAuthed, withQuery } from './posts';

export const mapApi = {
  /** Public: ACTIVE alerts, OPEN found reports and recent sightings inside `bbox`. */
  items: ({ bbox, species, types, since }: MapQuery) =>
    fetchMaybeAuthed(withQuery('/v1/map', { bbox, species, types, since }), {
      schema: mapResponseSchema,
    }),
};
