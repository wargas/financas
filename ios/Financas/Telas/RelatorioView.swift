import Charts
import SwiftUI

struct RelatorioView: View {
    @State private var ano = AnoMes.atual.ano
    @State private var tipo = Tipo.despesa
    @State private var estado: Estado<Relatorio> = .carregando

    var body: some View {
        NavigationStack {
            Carregamento(estado: estado, recarregar: carregar) { r in
                let cats = r.categorias.filter { $0.tipo == tipo }
                let total = CategoriaRelatorio(
                    id: -1, nome: tipo == .despesa ? "Total de despesas" : "Total de receitas", tipo: tipo,
                    metas: (0..<12).map { i in cats.reduce(0) { $0 + $1.metas[i] } },
                    realizado: (0..<12).map { i in cats.reduce(0) { $0 + $1.realizado[i] } })
                let n = Metas.mesesAvaliados(tipo, mesAtual: r.mesAtual)
                List {
                    Section {
                        Picker("Tipo", selection: $tipo) {
                            Text("Despesas").tag(Tipo.despesa)
                            Text("Receitas").tag(Tipo.receita)
                        }
                        .pickerStyle(.segmented)
                    }
                    Section { IndicadoresMeta(c: total, n: n, foraDaMeta: foraDaMeta(cats, n)) }
                        .listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
                    Section {
                        MetaChart(c: total).frame(height: 220).padding(.vertical, 8)
                    } header: {
                        Text("Meta × \(tipo == .despesa ? "gasto" : "recebido") por competência")
                    }
                    Section {
                        ForEach(cats) { c in
                            NavigationLink(value: c) { LinhaCategoria(c: c, n: n) }
                        }
                    } header: {
                        Text("Categorias · acumulado \(periodo(n))")
                    } footer: {
                        LegendaStatus().padding(.top, 4)
                    }
                }
                .refreshable { await carregar() }
                .navigationDestination(for: CategoriaRelatorio.self) { c in
                    RelatorioCategoriaView(c: c, ano: r.ano, mesAtual: r.mesAtual)
                }
            }
            .navigationTitle("Relatório")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    NavegadorPeriodo(rotulo: String(ano), anterior: { ano -= 1 }, proximo: { ano += 1 })
                }
            }
            .task(id: ano) { await carregar() }
        }
    }

    private func foraDaMeta(_ cats: [CategoriaRelatorio], _ n: Int) -> Int {
        guard n > 0 else { return 0 }
        return cats.filter { c in
            let s = Metas.avaliar(c.tipo, meta: c.metas.prefix(n).reduce(0, +),
                                  realizado: c.realizado.prefix(n).reduce(0, +), .fechado)
            return s != nil && s != .dentro
        }.count
    }

    private func carregar() async {
        if estado.dados == nil { estado = .carregando }
        do { estado = .pronto(try await API.shared.get("/api/v1/relatorio", ["ano": String(ano)])) }
        catch { if estado.dados == nil { estado = .erro(error.localizedDescription) } }
    }
}

func periodo(_ n: Int) -> String {
    n == 0 ? "—" : n == 1 ? MESES[0] : "\(MESES[0])–\(MESES[n - 1])"
}

private struct IndicadoresMeta: View {
    let c: CategoriaRelatorio
    let n: Int
    let foraDaMeta: Int?

    var body: some View {
        let meta = c.metas.prefix(n).reduce(0, +), real = c.realizado.prefix(n).reduce(0, +)
        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
            Indicador(titulo: "Meta acumulada", valor: meta.brl, detalhe: periodo(n))
            Indicador(titulo: c.tipo == .despesa ? "Gasto acumulado" : "Recebido acumulado", valor: real.brl,
                      detalhe: periodo(n))
            Indicador(titulo: "Cumprimento", valor: Metas.percentual(real, meta).map { "\($0)%" } ?? "—",
                      detalhe: c.tipo == .despesa ? "do orçamento (até 100% é dentro)" : "da meta (100%+ é dentro)")
            if let foraDaMeta {
                Indicador(titulo: "Categorias fora da meta", valor: "\(foraDaMeta)", detalhe: "no acumulado")
            }
        }
    }
}

private struct LinhaCategoria: View {
    let c: CategoriaRelatorio
    let n: Int

    var body: some View {
        let meta = c.metas.prefix(n).reduce(0, +), real = c.realizado.prefix(n).reduce(0, +)
        let status = n > 0 ? Metas.avaliar(c.tipo, meta: meta, realizado: real, .fechado) : nil
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(c.nome).lineLimit(1)
                Text("\(real.brl) de \(meta.brl)").font(.caption).foregroundStyle(.secondary).monospacedDigit()
            }
            Spacer()
            if let status { StatusIcone(status: status) }
            Text(Metas.percentual(real, meta).map { "\($0)%" } ?? (real > 0 ? "sem meta" : "—"))
                .font(.subheadline).monospacedDigit()
        }
    }
}

struct MetaChart: View {
    let c: CategoriaRelatorio

    var body: some View {
        Chart {
            ForEach(0..<12, id: \.self) { i in
                BarMark(x: .value("Mês", MESES[i]), y: .value("Valor", c.realizado[i]), width: .ratio(0.55))
                    .foregroundStyle(by: .value("Série", c.tipo == .despesa ? "Gasto" : "Recebido"))
                    .cornerRadius(3)
                LineMark(x: .value("Mês", MESES[i]), y: .value("Valor", c.metas[i]))
                    .foregroundStyle(by: .value("Série", "Meta"))
                    .lineStyle(StrokeStyle(lineWidth: 2, dash: [5, 4]))
                    .symbol { Circle().fill(Color.meta).frame(width: 8, height: 8) }
            }
        }
        .chartForegroundStyleScale(["Gasto": Color.despesa, "Recebido": Color.receita, "Meta": Color.meta])
        .chartYAxis {
            AxisMarks { v in
                AxisGridLine()
                AxisValueLabel { if let d = v.as(Double.self) { Text(d.brlCompacto) } }
            }
        }
        .chartLegend(position: .top, alignment: .leading)
    }
}

struct RelatorioCategoriaView: View {
    let c: CategoriaRelatorio
    let ano: Int
    let mesAtual: Int

    var body: some View {
        let n = Metas.mesesAvaliados(c.tipo, mesAtual: mesAtual)
        List {
            Section { IndicadoresMeta(c: c, n: n, foraDaMeta: nil) }
                .listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
            Section { MetaChart(c: c).frame(height: 220).padding(.vertical, 8) }
            Section {
                ForEach(0..<12, id: \.self) { i in
                    let status = Metas.avaliar(c.tipo, meta: c.metas[i], realizado: c.realizado[i],
                                               Metas.situacao(mes: i + 1, mesAtual: mesAtual))
                    HStack {
                        Text(MESES_LONGOS[i]).fontWeight(i + 1 == mesAtual ? .semibold : .regular)
                        Spacer()
                        VStack(alignment: .trailing, spacing: 2) {
                            Text(c.realizado[i].brl).monospacedDigit()
                            HStack(spacing: 4) {
                                if let status { StatusIcone(status: status) }
                                Text(Metas.percentual(c.realizado[i], c.metas[i]).map { "\($0)% de \(c.metas[i].brlCompacto)" }
                                     ?? "sem meta")
                            }
                            .font(.caption).foregroundStyle(.secondary).monospacedDigit()
                        }
                    }
                    .accessibilityElement(children: .combine)
                }
            } header: {
                Text("Mês a mês")
            } footer: {
                LegendaStatus().padding(.top, 4)
            }
        }
        .navigationTitle(c.nome)
        .navigationBarTitleDisplayMode(.inline)
    }
}
