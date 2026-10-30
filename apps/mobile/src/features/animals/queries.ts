import { type CreateAnimalBody, type Species, type UpdateAnimalBody } from '@patudos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type Animal, animalsApi } from '@/api/animals';
import { useSession } from '@/auth/session-store';
import { healthKeys } from '@/features/health/keys';

export const animalKeys = {
  all: ['animals'] as const,
  mine: () => ['animals', 'mine'] as const,
  detail: (id: string) => ['animals', id] as const,
};
export const breedKeys = {
  bySpecies: (species: Species) => ['breeds', species] as const,
};

export function useMyAnimals() {
  const status = useSession((s) => s.status);
  return useQuery({
    queryKey: animalKeys.mine(),
    queryFn: animalsApi.listMine,
    enabled: status === 'signedIn',
  });
}

export function useAnimal(id: string | undefined) {
  return useQuery({
    queryKey: animalKeys.detail(id ?? ''),
    queryFn: () => animalsApi.get(id as string),
    enabled: !!id,
  });
}

export function useBreeds(species: Species | undefined) {
  return useQuery({
    queryKey: breedKeys.bySpecies(species ?? 'OTHER'),
    queryFn: () => animalsApi.breeds(species as Species),
    enabled: !!species,
    staleTime: 24 * 60 * 60 * 1000,
  });
}

export function useCreateAnimal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateAnimalBody) => animalsApi.create(body),
    onSuccess: (animal) => {
      queryClient.setQueryData<Animal>(animalKeys.detail(animal.id), animal);
      void queryClient.invalidateQueries({ queryKey: animalKeys.mine() });
    },
  });
}

export interface UpdateAnimalVariables {
  id: string;
  body: UpdateAnimalBody;
  /** When set, PUT /animals/:id/photos runs after the PATCH. */
  photoIds?: string[];
}

export function useUpdateAnimal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, body, photoIds }: UpdateAnimalVariables) => {
      const updated = await animalsApi.update(id, body);
      return photoIds ? animalsApi.setPhotos(id, photoIds) : updated;
    },
    onSuccess: (animal) => {
      queryClient.setQueryData<Animal>(animalKeys.detail(animal.id), animal);
      void queryClient.invalidateQueries({ queryKey: animalKeys.mine() });
    },
  });
}

export function useDeleteAnimal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => animalsApi.remove(id),
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: animalKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: animalKeys.mine() });
      // Its booklet went with it ("Próximos cuidados" of every animal included).
      void queryClient.invalidateQueries({ queryKey: healthKeys.all });
    },
  });
}
