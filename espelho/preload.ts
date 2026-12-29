// O código de lib/ marca os módulos de servidor com `import "server-only"`, que
// lança fora do Next. Aqui (fora do Next, só no servidor) o import vira vazio.
// O pacote `next` não é instalado na imagem: os poucos usos dele em lib/ ganham
// substitutos que se comportam como "fora de uma requisição".
// Carregado com `bun --preload`; usa a API de plugins do Bun em tempo de execução.

type PluginBun = {
  name: string;
  setup(build: {
    onLoad(
      opcoes: { filter: RegExp },
      carregar: () => { contents: string; loader: "js" },
    ): void;
    module(
      especificador: string,
      carregar: () => { exports: Record<string, unknown>; loader: "object" },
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

const foraDoNext = () => {
  throw new Error("Fora de uma requisição do Next");
};

Bun.plugin({
  name: "next",
  setup(build) {
    // after() fora de uma requisição lança; quem usa já trata isso.
    build.module("next/server", () => ({
      exports: { after: foraDoNext },
      loader: "object",
    }));
    // Sem redirect()/notFound() fora do Next: nada a relançar.
    build.module("next/navigation", () => ({
      exports: { unstable_rethrow: () => {} },
      loader: "object",
    }));
  },
});

export {};
