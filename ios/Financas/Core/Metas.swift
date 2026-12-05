import Foundation

// Mesmas regras do relatório web (lib/relatorio/tipos.ts).

enum Situacao { case fechado, aberto, futuro }

enum StatusMeta: CaseIterable {
    case dentro, atencao, fora, semMeta

    var rotulo: String {
        switch self {
        case .dentro: "Dentro da meta"
        case .atencao: "Até 10% fora"
        case .fora: "Fora da meta"
        case .semMeta: "Sem meta"
        }
    }

    var icone: String {
        switch self {
        case .dentro: "checkmark.circle.fill"
        case .atencao: "exclamationmark.triangle.fill"
        case .fora: "xmark.circle.fill"
        case .semMeta: "circle.dashed"
        }
    }
}

enum Metas {
    static let tolerancia = 0.1

    static func situacao(mes: Int, mesAtual: Int) -> Situacao {
        mes < mesAtual ? .fechado : mes == mesAtual ? .aberto : .futuro
    }

    /// Despesa cumpre gastando até a meta; receita, recebendo ao menos a meta (só com o mês fechado).
    static func avaliar(_ tipo: Tipo, meta: Double, realizado: Double, _ situacao: Situacao) -> StatusMeta? {
        if situacao == .futuro || (meta == 0 && realizado == 0) { return nil }
        if tipo == .despesa {
            if meta == 0 { return .semMeta }
            let r = realizado / meta
            return r <= 1 ? .dentro : r <= 1 + tolerancia ? .atencao : .fora
        }
        if situacao == .aberto { return nil }
        if meta == 0 { return .dentro }
        let r = realizado / meta
        return r >= 1 ? .dentro : r >= 1 - tolerancia ? .atencao : .fora
    }

    /// Meses no acumulado: despesas até o mês corrente; receitas só meses fechados.
    static func mesesAvaliados(_ tipo: Tipo, mesAtual: Int) -> Int {
        max(0, min(12, tipo == .despesa ? mesAtual : mesAtual - 1))
    }

    static func percentual(_ realizado: Double, _ meta: Double) -> Int? {
        meta > 0 ? Int((realizado / meta * 100).rounded()) : nil
    }
}
