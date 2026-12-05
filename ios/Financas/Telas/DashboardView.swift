import Charts
import SwiftUI

struct DashboardView: View {
    @State private var mes = AnoMes.atual
    @State private var estado: Estado<Dashboard> = .carregando
    @State private var erro: String?

    var body: some View {
        NavigationStack {
            Carregamento(estado: estado, recarregar: carregar) { d in
                List {
                    Section { indicadores(d) }
                        .listRowInsets(EdgeInsets()).listRowBackground(Color.clear)

                    Section("Receitas × despesas em \(String(d.ano))") {
                        FluxoChart(fluxo: d.fluxo).frame(height: 220).padding(.vertical, 8)
                    }

                    Section {
                        if d.despesas.isEmpty {
                            Text("Sem despesas ou metas neste mês.").foregroundStyle(.secondary)
                        }
                        ForEach(d.despesas) { DespesaMetaLinha(item: $0, situacao: situacao(d)) }
                    } header: {
                        Text("Despesas × metas")
                    } footer: {
                        Text("Por competência.")
                    }

                    Section("A pagar até o fim do mês") {
                        if d.pendentes.isEmpty {
                            Label("Nada pendente", systemImage: "checkmark.circle").foregroundStyle(.secondary)
                        }
                        ForEach(d.pendentes) { l in
                            HStack {
                                Button { Task { await marcarPago(l) } } label: {
                                    Image(systemName: "circle").font(.title3)
                                }
                                .buttonStyle(.borderless)
                                .accessibilityLabel(l.tipo == .receita ? "Marcar como recebido" : "Marcar como pago")
                                VStack(alignment: .leading) {
                                    Text(l.descricao).lineLimit(1)
                                    Text("\(Datas.formatar(l.data)) · \(l.categoriaNome)")
                                        .font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer()
                                Text(l.valor.brl).monospacedDigit()
                            }
                        }
                    }
                }
                .refreshable { await carregar() }
            }
            .navigationTitle("Início")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    NavegadorPeriodo(rotulo: mes.nome, anterior: { mes = mes.deslocado(-1) },
                                     proximo: { mes = mes.deslocado(1) })
                }
            }
            .task(id: mes) { await carregar() }
            .alertaDeErro($erro)
        }
    }

    private func situacao(_ d: Dashboard) -> Situacao {
        let atual = AnoMes.atual
        let m = AnoMes(ano: d.ano, mes: d.mes)
        return m < atual ? .fechado : m == atual ? .aberto : .futuro
    }

    @ViewBuilder
    private func indicadores(_ d: Dashboard) -> some View {
        let r = d.totais.receita, dsp = d.totais.despesa
        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
            Indicador(titulo: "Receitas do mês", valor: r.lancado.brl,
                      detalhe: "Recebido \(r.pago.brl) · meta \(r.planejado.brl)")
            Indicador(titulo: "Despesas do mês", valor: dsp.lancado.brl,
                      detalhe: "Pago \(dsp.pago.brl) · meta \(dsp.planejado.brl)")
            Indicador(titulo: "Saldo", valor: (r.lancado - dsp.lancado).brl, detalhe: "Receitas − despesas")
            Indicador(titulo: "Saldo planejado", valor: (r.planejado - dsp.planejado).brl, detalhe: "Pelas metas do mês")
        }
    }

    private func carregar() async {
        if estado.dados == nil { estado = .carregando }
        do { estado = .pronto(try await API.shared.get("/api/v1/dashboard", ["mes": mes.chave])) }
        catch { if estado.dados == nil { estado = .erro(error.localizedDescription) } else { erro = error.localizedDescription } }
    }

    private func marcarPago(_ l: Lancamento) async {
        struct Corpo: Encodable { let pago: Bool }
        do {
            try await API.shared.enviar("PUT", "/api/v1/lancamentos/\(l.id)/pago", corpo: Corpo(pago: true))
            await carregar()
        } catch { erro = error.localizedDescription }
    }
}

private struct DespesaMetaLinha: View {
    let item: DespesaMeta
    let situacao: Situacao

    var body: some View {
        let status = Metas.avaliar(.despesa, meta: item.meta, realizado: item.lancado, situacao)
        let fracao = item.meta > 0 ? min(item.lancado / item.meta, 1) : (item.lancado > 0 ? 1 : 0)
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(item.nome).lineLimit(1)
                Spacer()
                if let status { StatusIcone(status: status).font(.caption) }
                Text(Metas.percentual(item.lancado, item.meta).map { "\($0)%" } ?? "sem meta")
                    .font(.caption).foregroundStyle(.secondary).monospacedDigit()
            }
            ProgressView(value: fracao).tint(.despesa)
            Text("\(item.lancado.brl) de \(item.meta.brl)").font(.caption).foregroundStyle(.secondary)
                .monospacedDigit()
        }
        .padding(.vertical, 2)
    }
}

struct FluxoChart: View {
    let fluxo: [FluxoMes]

    var body: some View {
        Chart {
            ForEach(fluxo) { m in
                BarMark(x: .value("Mês", MESES[m.mes - 1]), y: .value("Valor", m.receitas), width: .fixed(7))
                    .foregroundStyle(by: .value("Tipo", "Receitas"))
                    .position(by: .value("Tipo", "Receitas"))
                    .cornerRadius(3)
                BarMark(x: .value("Mês", MESES[m.mes - 1]), y: .value("Valor", m.despesas), width: .fixed(7))
                    .foregroundStyle(by: .value("Tipo", "Despesas"))
                    .position(by: .value("Tipo", "Despesas"))
                    .cornerRadius(3)
            }
        }
        .chartForegroundStyleScale(["Receitas": Color.receita, "Despesas": Color.despesa])
        .chartYAxis {
            AxisMarks { v in
                AxisGridLine()
                AxisValueLabel { if let d = v.as(Double.self) { Text(d.brlCompacto) } }
            }
        }
        .chartLegend(position: .top, alignment: .leading)
    }
}
