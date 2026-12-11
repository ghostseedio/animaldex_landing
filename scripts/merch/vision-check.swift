// vision-check: for each image path prints one JSON line {path, faces, faceMaxArea, humans, qr:[payloads]}
// Uses Apple Vision only (free, on-device). Usage: swift vision-check.swift img1 [img2 ...]
import Foundation
import Vision
import AppKit

for path in CommandLine.arguments.dropFirst() {
    guard let img = NSImage(contentsOfFile: path),
          let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
        print("{\"path\":\"\(path)\",\"error\":\"unreadable\"}"); continue
    }
    let faces = VNDetectFaceRectanglesRequest()
    let humans = VNDetectHumanRectanglesRequest()
    humans.upperBodyOnly = false
    let saliency = VNGenerateAttentionBasedSaliencyImageRequest()
    let codes = VNDetectBarcodesRequest()
    codes.symbologies = [.qr]
    let handler = VNImageRequestHandler(cgImage: cg, options: [:])
    try? handler.perform([faces, humans, codes, saliency])
    let f = faces.results ?? []
    let maxArea = f.map { Double($0.boundingBox.width * $0.boundingBox.height) }.max() ?? 0
    let maxConf = f.map { Double($0.confidence) }.max() ?? 0
    let h = (humans.results ?? []).filter { $0.confidence > 0.5 }
    // Union of salient objects, in top-left-origin unit coords: focus = its centre.
    var focus = "null"
    if let objs = (saliency.results?.first as? VNSaliencyImageObservation)?.salientObjects, !objs.isEmpty {
        var u = objs[0].boundingBox
        for o in objs.dropFirst() { u = u.union(o.boundingBox) }
        focus = String(format: "{\"x\":%.4f,\"y\":%.4f,\"w\":%.4f,\"h\":%.4f}", u.midX, 1 - u.midY, u.width, u.height)
    }
    let q = (codes.results ?? []).compactMap { $0.payloadStringValue }
    let qj = q.map { "\"" + $0.replacingOccurrences(of: "\"", with: "\\\"") + "\"" }.joined(separator: ",")
    print("{\"path\":\"\(path)\",\"faces\":\(f.count),\"faceMaxArea\":\(String(format: "%.4f", maxArea)),\"faceMaxConf\":\(String(format: "%.2f", maxConf)),\"humans\":\(h.count),\"qr\":[\(qj)],\"focus\":\(focus)}")
}
