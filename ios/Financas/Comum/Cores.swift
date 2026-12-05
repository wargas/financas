import SwiftUI
import UIKit

extension Color {
    /// Cor com passos próprios para claro/escuro (mesma paleta validada da versão web).
    init(claro: UInt32, escuro: UInt32) {
        self.init(UIColor { t in
            let v = t.userInterfaceStyle == .dark ? escuro : claro
            return UIColor(red: CGFloat((v >> 16) & 0xFF) / 255, green: CGFloat((v >> 8) & 0xFF) / 255,
                           blue: CGFloat(v & 0xFF) / 255, alpha: 1)
        })
    }

    static let receita = Color(claro: 0x257DE0, escuro: 0x338CED)
    static let despesa = Color(claro: 0xF47230, escuro: 0xE76624)
    static let meta = Color(claro: 0x3D3D3D, escuro: 0xC2C2C2)

    // Status reservados (nunca usados como cor de série); sempre com ícone + rótulo.
    static let statusBom = Color(claro: 0x0AAC23, escuro: 0x0AAC23)
    static let statusAtencao = Color(claro: 0xFBB315, escuro: 0xFBB315)
    static let statusCritico = Color(claro: 0xDC3C3D, escuro: 0xDC3C3D)

    static func doTipo(_ t: Tipo) -> Color { t == .receita ? .receita : .despesa }
}

extension StatusMeta {
    var cor: Color {
        switch self {
        case .dentro: .statusBom
        case .atencao: .statusAtencao
        case .fora: .statusCritico
        case .semMeta: .secondary
        }
    }
}
