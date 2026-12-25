import XCTest

/// Juega el tutorial en un simulador de iPhone con gestos del sistema, como lo haría una persona.
final class JuegoUITests: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "io.github.alperonoberto.mareta")

  func foto(_ nombre: String) {
    try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "/tmp/mareta-ios/\(nombre).png"))
  }
  func punto(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate { app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y)) }
  /// iOS presenta como interruptores los botones que se quedan pulsados (aria-pressed), como las tarjetas de la estantería
  func boton(_ inicio: String) -> XCUIElement {
    let tipos = [XCUIElement.ElementType.button, .switch].map { NSNumber(value: $0.rawValue) }
    return app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@ AND elementType IN %@", inicio, tipos)).firstMatch
  }
  func espera(_ texto: String, _ s: TimeInterval = 25) -> Bool {
    app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", texto)).firstMatch.waitForExistence(timeout: s)
  }
  /// Como XCTAssertTrue, pero si falla deja una captura y lo que había en pantalla
  func exige(_ bien: Bool, _ mensaje: String) {
    if bien { return }
    foto("fallo-\(name.contains("Google") ? "google" : "tutorial")")
    try? app.debugDescription.write(toFile: "/tmp/mareta-ios/fallo.txt", atomically: true, encoding: .utf8)
    XCTFail(mensaje)
  }

  /// No entra en ninguna cuenta: comprueba que iOS ofrece abrir Google y que cancelar no rompe nada.
  func testGoogle() throws {
    continueAfterFailure = false
    app.launch()
    exige(boton("Entrar con Google").waitForExistence(timeout: 90), "no se ofrece entrar con Google"); sleep(2)
    boton("Entrar con Google").tap()
    let aviso = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
    exige(aviso.waitForExistence(timeout: 40), "no se abre Google"); foto("0-google")
    aviso.buttons.element(boundBy: 0).tap()
    exige(espera("No se ha terminado de entrar con Google"), "cancelar no vuelve al juego"); foto("0-google-cancelado")
  }

  func testTutorial() throws {
    continueAfterFailure = false
    app.launch()
    exige(boton("Empezar").waitForExistence(timeout: 90), "no aparece la portada")
    sleep(4); foto("a0-portada") // el botón existe antes de que se quite la pantalla de carga, y hasta entonces iOS ignora los toques
    boton("Empezar").tap()
    exige(espera("Muévete por la cala"), "no empieza el tutorial")
    sleep(3); foto("a-tutorial")

    // Paso 1: arrastrar con un dedo
    for _ in 0..<4 where !espera("Acércate y aléjate", 3) { punto(0.25, 0.4).press(forDuration: 0.05, thenDragTo: punto(0.8, 0.45)) }
    exige(espera("Acércate y aléjate"), "arrastrar no mueve la cámara"); foto("b-zoom")

    // Paso 2: pellizcar
    for _ in 0..<4 where !espera("Gira la vista", 3) { app.webViews.firstMatch.pinch(withScale: 1.8, velocity: 1.5) }
    exige(espera("Gira la vista"), "pellizcar no acerca la cámara"); foto("c-girar")

    // Paso 3: XCUITest no sabe deslizar dos dedos juntos, así que se usa la salida que ofrece el propio tutorial
    // (la tarjeta se recoloca al aparecer el botón: se le da un segundo)
    exige(boton("Pasar al siguiente").waitForExistence(timeout: 60), "no se puede saltar el paso")
    for _ in 0..<3 where !espera("Tu primera casa", 3) { sleep(1); if boton("Pasar al siguiente").exists { boton("Pasar al siguiente").tap() } }

    // Paso 4 y 5: construir y subir una planta
    exige(espera("Tu primera casa"), "no se pasa a construir"); exige(boton("Casa").waitForExistence(timeout: 10), "no está la casa en la estantería"); boton("Casa").tap(); sleep(3); foto("d-elegir")
    for y in [0.33, 0.30, 0.37, 0.27] as [CGFloat] where !espera("Hazla crecer", 4) { punto(0.5, y).tap() }
    exige(espera("Hazla crecer"), "no se construye la casa"); sleep(3); foto("e-casa")
    // La cámara se acerca a la casa, que queda por encima de la tarjeta del tutorial y a la derecha de los encargos
    for y in [0.255, 0.27, 0.24, 0.285] as [CGFloat] where !espera("Conoce tus edificios", 4) { punto(0.53, y).tap() }
    exige(espera("Conoce tus edificios"), "no sube de planta"); sleep(2); foto("f-planta")
    boton("Saltar tutorial").tap(); sleep(2)

    // Hoja de Ionic: se abre a media altura y se cierra arrastrándola hacia abajo
    boton("Ajustes y cuenta").tap()
    exige(boton("Copia con código").waitForExistence(timeout: 10), "no se abren los ajustes"); sleep(2); foto("f2-ajustes")
    for _ in 0..<3 where boton("Copia con código").exists { punto(0.5, 0.535).press(forDuration: 0.1, thenDragTo: punto(0.5, 0.97)); sleep(2) }
    exige(!boton("Copia con código").exists, "la hoja no se cierra al arrastrarla")

    // Cerrar y volver a abrir: la partida sigue ahí
    app.terminate(); app.launch()
    exige(boton("Volver a").waitForExistence(timeout: 90), "la partida no se ha guardado"); sleep(3); foto("g-volver")
    XCUIDevice.shared.orientation = .landscapeLeft; sleep(3); boton("Volver a").tap(); sleep(4); foto("h-apaisado")
  }
}
