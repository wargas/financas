// O código de lib/ marca os módulos de servidor com `import "server-only"`, que
// lança fora do Next. Aqui (fora do Next, só no servidor) o import vira vazio.
// Carregado com `bun --preload`; usa a API de plugins do Bun em tempo de execução.

type PluginBun = {
  name: string;
  setup(build: {
    onLoad(
      opcoes: { filter: RegExp },
      carregar: () => { contents: string; loader: "js" },
    ): void;
  }): void;
};

const { Bun } = globalThis as unknown as {
  Bun: { plugin(p: PluginBun): void };
};

Bun.plugin({
  name: "server-only",
  setup(build) {
    build.onLoad({ filter: /server-only[\\/]index\.js$/ }, () => ({
      contents: "",
      loader: "js",
    }));
  },
});

export {};
