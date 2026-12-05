import SwiftUI

struct StatusIcone: View {
    let status: StatusMeta
    var body: some View {
        Image(systemName: status.icone)
            .foregroundStyle(status.cor)
            .accessibilityLabel(status.rotulo)
    }
}

struct LegendaStatus: View {
    var body: some View {
        ViewThatFits {
            HStack(spacing: 12) { itens }
            VStack(alignment: .leading, spacing: 4) { itens }
        }
        .font(.caption)
        .foregroundStyle(.secondary)
    }

    @ViewBuilder private var itens: some View {
        ForEach(StatusMeta.allCases, id: \.self) { s in
            Label { Text(s.rotulo) } icon: { StatusIcone(status: s) }
        }
    }
}

/// Cartão de indicador (título, valor grande, detalhe).
struct Indicador: View {
    let titulo: String
    let valor: String
    var detalhe: String? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(titulo).font(.caption).foregroundStyle(.secondary)
            Text(valor).font(.title3.weight(.semibold)).monospacedDigit()
                .lineLimit(1).minimumScaleFactor(0.6)
            if let detalhe {
                Text(detalhe).font(.caption2).foregroundStyle(.secondary).lineLimit(2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(.background.secondary, in: RoundedRectangle(cornerRadius: 12))
    }
}

/// Setas ‹ rótulo › para navegar entre períodos (mês, ano, dia).
struct NavegadorPeriodo: View {
    let rotulo: String
    let anterior: () -> Void
    let proximo: () -> Void

    var body: some View {
        HStack(spacing: 4) {
            Button(action: anterior) { Image(systemName: "chevron.left") }
                .accessibilityLabel("Período anterior")
            Text(rotulo).font(.subheadline.weight(.medium)).monospacedDigit()
                .frame(minWidth: 120)
            Button(action: proximo) { Image(systemName: "chevron.right") }
                .accessibilityLabel("Próximo período")
        }
    }
}

/// Estado de carregamento genérico: conteúdo, erro com "tentar de novo" ou spinner.
struct Carregamento<T, Conteudo: View>: View {
    let estado: Estado<T>
    let recarregar: () async -> Void
    @ViewBuilder let conteudo: (T) -> Conteudo

    var body: some View {
        switch estado {
        case .carregando:
            ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
        case .erro(let msg):
            ContentUnavailableView {
                Label("Não foi possível carregar", systemImage: "exclamationmark.triangle")
            } description: {
                Text(msg)
            } actions: {
                Button("Tentar de novo") { Task { await recarregar() } }
            }
        case .pronto(let dados):
            conteudo(dados)
        }
    }
}

enum Estado<T> {
    case carregando
    case erro(String)
    case pronto(T)

    var dados: T? { if case .pronto(let d) = self { d } else { nil } }
}

extension View {
    /// Alerta simples para mensagens de erro opcionais.
    func alertaDeErro(_ mensagem: Binding<String?>) -> some View {
        alert("Não deu certo", isPresented: Binding(get: { mensagem.wrappedValue != nil },
                                                   set: { if !$0 { mensagem.wrappedValue = nil } })) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(mensagem.wrappedValue ?? "")
        }
    }
}

/// Selo pequeno (parcela, competência, natureza).
struct Selo: View {
    let texto: String
    var body: some View {
        Text(texto)
            .font(.caption2)
            .padding(.horizontal, 6).padding(.vertical, 2)
            .overlay(Capsule().stroke(.secondary.opacity(0.4)))
            .foregroundStyle(.secondary)
    }
}
