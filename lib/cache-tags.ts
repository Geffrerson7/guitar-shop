export const cacheTags = {
  productos: "productos",
  producto: (id: number) => `producto:${id}`,
  categorias: "categorias",
} as const;
