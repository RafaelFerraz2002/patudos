/** Same key structure as the pt-PT source dictionary, any string values. */
export type DeepStringify<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepStringify<T[K]>;
};
