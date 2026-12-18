// swift-tools-version: 6.0
import PackageDescription
let package = Package(name: "Finanzwerkstatt", platforms: [.macOS(.v15)], products: [
    .library(name: "FinanzwerkstattCore", targets: ["FinanzwerkstattCore"]),
    .executable(name: "finanzwerkstatt", targets: ["FinanzwerkstattCLI"])
], dependencies: [
    .package(url: "file:///Volumes/Kurmann-Software/git/kurmann-komponenten.git", exact: "0.51.0")
], targets: [
    .target(name: "FinanzwerkstattCore", dependencies: [.product(name: "Cassette", package: "kurmann-komponenten")]),
    .executableTarget(name: "FinanzwerkstattCLI", dependencies: ["FinanzwerkstattCore"]),
    .testTarget(name: "FinanzwerkstattCoreTests", dependencies: ["FinanzwerkstattCore"])
])
