import ExpoModulesCore
import AVFoundation
import UIKit
import QuartzCore

public class BlurrrRendererModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BlurrrRenderer")

    AsyncFunction("getCapabilities") { () -> [String: Any] in
      return ["platform": "ios", "engine": "AVFoundation", "singleClipExport": true, "timelineComposition": true, "timelineLimits": ["Vidéos superposées, images locales, calques texte, transformations statiques et pistes audio avec volume/fondus.", "Effets avancés, masques, images clés et vitesse variable restent exclus."]]
    }

    AsyncFunction("getMediaInfo") { (inputUri: String) async throws -> [String: Any] in
      guard let inputURL = URL(string: inputUri) else {
        throw NSError(domain: "BlurrrRenderer", code: 5, userInfo: [NSLocalizedDescriptionKey: "Adresse du média invalide."])
      }
      let asset = AVURLAsset(url: inputURL)
      let duration = try await asset.load(.duration)
      let seconds = CMTimeGetSeconds(duration)
      guard seconds.isFinite && seconds > 0 else {
        throw NSError(domain: "BlurrrRenderer", code: 6, userInfo: [NSLocalizedDescriptionKey: "La durée de ce média n’a pas pu être lue."])
      }
      let tracks = try await asset.loadTracks(withMediaType: .video)
      var width = 0
      var height = 0
      if let track = tracks.first {
        let size = try await track.load(.naturalSize)
        width = Int(abs(size.width))
        height = Int(abs(size.height))
      }
      return ["duration": seconds, "width": width, "height": height]
    }

    AsyncFunction("exportTimeline") { (plan: [String: Any]) async throws -> [String: Any] in
      return try await exportTimeline(plan: plan)
    }

    AsyncFunction("exportClip") { (inputUri: String, trimStart: Double, trimEnd: Double?) async throws -> [String: Any] in
      guard let inputURL = URL(string: inputUri), trimStart >= 0, trimEnd == nil || trimEnd! > trimStart else {
        throw NSError(domain: "BlurrrRenderer", code: 1, userInfo: [NSLocalizedDescriptionKey: "Adresse ou plage de découpage invalide."])
      }
      let asset = AVURLAsset(url: inputURL)
      let assetDuration = CMTimeGetSeconds(try await asset.load(.duration))
      let end = min(trimEnd ?? assetDuration, assetDuration)
      guard end > trimStart else { throw NSError(domain: "BlurrrRenderer", code: 7, userInfo: [NSLocalizedDescriptionKey: "La plage demandée dépasse la durée du média."]) }
      guard let session = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetHighestQuality) else {
        throw NSError(domain: "BlurrrRenderer", code: 2, userInfo: [NSLocalizedDescriptionKey: "Export AVFoundation indisponible pour ce média."])
      }
      let outputURL = FileManager.default.temporaryDirectory.appendingPathComponent("blurrr-\(UUID().uuidString).mp4")
      session.outputURL = outputURL
      session.outputFileType = .mp4
      session.timeRange = CMTimeRange(start: CMTime(seconds: trimStart, preferredTimescale: 600), duration: CMTime(seconds: end - trimStart, preferredTimescale: 600))
      session.shouldOptimizeForNetworkUse = true
      try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
        session.exportAsynchronously {
          switch session.status {
          case .completed: continuation.resume()
          case .failed, .cancelled: continuation.resume(throwing: session.error ?? NSError(domain: "BlurrrRenderer", code: 3, userInfo: [NSLocalizedDescriptionKey: "L'export a échoué."]))
          default: continuation.resume(throwing: NSError(domain: "BlurrrRenderer", code: 4, userInfo: [NSLocalizedDescriptionKey: "État d'export inattendu."]))
          }
        }
      }
      let videoTracks = try await asset.loadTracks(withMediaType: .video)
      var width = 0
      var height = 0
      if let track = videoTracks.first {
        let size = try await track.load(.naturalSize)
        width = Int(abs(size.width)); height = Int(abs(size.height))
      }
      return ["uri": outputURL.absoluteString, "width": width, "height": height]
    }
  }

  private func number(_ object: [String: Any], _ key: String, _ fallback: Double = 0) -> Double {
    return (object[key] as? NSNumber)?.doubleValue ?? fallback
  }

  /** Native iOS timeline export: multiple video layers plus mixed audio tracks.
   *  This deliberately rejects unsupported visual processing rather than silently omitting it.
   */
  private func exportTimeline(plan: [String: Any]) async throws -> [String: Any] {
    let clips = plan["clips"] as? [[String: Any]] ?? []
    guard !clips.isEmpty else { throw NSError(domain: "BlurrrRenderer", code: 20, userInfo: [NSLocalizedDescriptionKey: "Le montage est vide."]) }
    let output = plan["output"] as? [String: Any] ?? [:]
    let width = max(2, (output["width"] as? NSNumber)?.intValue ?? 1080)
    let height = max(2, (output["height"] as? NSNumber)?.intValue ?? 1920)
    let fps = max(1, (output["fps"] as? NSNumber)?.intValue ?? 30)
    let includeAudio = output["includeAudio"] as? Bool ?? true
    let visual = clips.filter { ($0["kind"] as? String) == "video" || ($0["kind"] as? String) == "image" || $0["text"] != nil }
    guard !visual.isEmpty else { throw NSError(domain: "BlurrrRenderer", code: 21, userInfo: [NSLocalizedDescriptionKey: "Ajoute au moins une vidéo, image ou titre au montage."]) }
    guard clips.contains(where: { ($0["kind"] as? String) == "video" }) else { throw NSError(domain: "BlurrrRenderer", code: 21, userInfo: [NSLocalizedDescriptionKey: "Ajoute au moins une vidéo comme arrière-plan du montage."]) }

    for clip in clips {
      let name = clip["id"] as? String ?? "clip"
      let kind = clip["kind"] as? String ?? ""
      if let effects = clip["effects"] as? [Any], !effects.isEmpty { throw NSError(domain: "BlurrrRenderer", code: 23, userInfo: [NSLocalizedDescriptionKey: "Les effets avancés ne sont pas encore pris en charge à l’export iOS (\(name))."]) }
      if let effects = clip["effectConfigs"] as? [Any], !effects.isEmpty { throw NSError(domain: "BlurrrRenderer", code: 23, userInfo: [NSLocalizedDescriptionKey: "Les effets avancés ne sont pas encore pris en charge à l’export iOS (\(name))."]) }
      if clip["mask"] != nil || clip["color"] != nil { throw NSError(domain: "BlurrrRenderer", code: 24, userInfo: [NSLocalizedDescriptionKey: "Masques et colorimétrie avancée ne sont pas encore rendus à l’export iOS (\(name))."]) }
      if abs(number(clip, "speed", 1) - 1) > 0.001 || !(clip["speedCurve"] as? [Any] ?? []).isEmpty { throw NSError(domain: "BlurrrRenderer", code: 25, userInfo: [NSLocalizedDescriptionKey: "La vitesse variable n’est pas encore rendue à l’export iOS (\(name))."]) }
      if !(clip["keyframes"] as? [Any] ?? []).isEmpty { throw NSError(domain: "BlurrrRenderer", code: 26, userInfo: [NSLocalizedDescriptionKey: "Les images clés animées ne sont pas encore rendues à l’export iOS (\(name))."]) }
      if let blend = clip["blendMode"] as? String, !blend.isEmpty && blend != "normal" { throw NSError(domain: "BlurrrRenderer", code: 27, userInfo: [NSLocalizedDescriptionKey: "Ce mode de fusion n’est pas encore pris en charge à l’export iOS."]) }
      if kind == "audio", !includeAudio { continue }
    }

    let composition = AVMutableComposition()
    var videoRecords: [(track: AVMutableCompositionTrack, start: Double, end: Double, order: Double, transform: CGAffineTransform, opacity: Float)] = []
    var audioParameters: [AVMutableAudioMixInputParameters] = []
    var overlayLayers: [CALayer] = []
    let timelineEnd = clips.map { number($0, "timelineEnd") }.max() ?? 0

    for clip in clips {
      let kind = clip["kind"] as? String ?? ""
      if kind == "audio" && !includeAudio { continue }
      let start = number(clip, "timelineStart")
      let end = number(clip, "timelineEnd")
      guard start >= 0, end > start else { throw NSError(domain: "BlurrrRenderer", code: 32, userInfo: [NSLocalizedDescriptionKey: "Plage de montage invalide."]) }
      if kind == "image" || clip["text"] != nil {
        let transform = clip["transform"] as? [String: Any] ?? [:]
        let layer = CALayer()
        layer.frame = CGRect(x: 0, y: 0, width: width, height: height)
        layer.opacity = 0
        layer.contentsGravity = .resizeAspect
        if kind == "image", let uri = clip["uri"] as? String, !uri.isEmpty, let url = URL(string: uri), let data = try? Data(contentsOf: url), let image = UIImage(data: data) {
          layer.contents = image.cgImage
        }
        let textConfig = clip["text"] as? [String: Any]
        let textValue = textConfig?["value"] as? String ?? (clip["text"] as? String ?? "")
        if !textValue.isEmpty {
          let textLayer = CATextLayer()
          textLayer.string = textValue
          textLayer.alignmentMode = .center
          textLayer.isWrapped = true
          textLayer.contentsScale = UIScreen.main.scale
          textLayer.foregroundColor = UIColor.white.cgColor
          let textColor = (clip["textColor"] as? String) ?? (textConfig?["color"] as? String) ?? "#FFFFFF"
          textLayer.foregroundColor = UIColor(hex: textColor)?.cgColor ?? UIColor.white.cgColor
          let textSize = textConfig?["size"] as? NSNumber
          let resolvedTextSize = textSize?.doubleValue ?? number(clip, "textSize", 32)
          textLayer.fontSize = CGFloat(max(8, min(240, resolvedTextSize)))
          textLayer.frame = CGRect(x: width * 0.08, y: height * 0.35, width: width * 0.84, height: height * 0.3)
          layer.addSublayer(textLayer)
        }
        let scale = CGFloat(max(0.05, min(10, number(transform, "scale", 100) / 100)))
        let rotation = CGFloat(number(transform, "rotation") * .pi / 180)
        let opacity = Float(max(0, min(100, number(transform, "opacity", 100))) / 100)
        let x = CGFloat(number(transform, "x"))
        let y = CGFloat(number(transform, "y"))
        layer.position = CGPoint(x: CGFloat(width) / 2 + x, y: CGFloat(height) / 2 + y)
        layer.setAffineTransform(CGAffineTransform(rotationAngle: rotation).scaledBy(x: scale, y: scale))
        let visibility = CAKeyframeAnimation(keyPath: "opacity")
        visibility.values = [0, opacity, opacity, 0]
        visibility.keyTimes = [0, NSNumber(value: max(0, min(1, start / max(0.001, timelineEnd)))), NSNumber(value: max(0, min(1, end / max(0.001, timelineEnd)))), 1]
        visibility.duration = max(0.001, timelineEnd)
        visibility.beginTime = AVCoreAnimationBeginTimeAtZero
        visibility.fillMode = .both
        visibility.isRemovedOnCompletion = false
        layer.add(visibility, forKey: "blurrr-visibility")
        overlayLayers.append(layer)
        continue
      }
      guard kind == "video" || kind == "audio" else { continue }
      guard let uri = clip["uri"] as? String, let url = URL(string: uri) else { throw NSError(domain: "BlurrrRenderer", code: 30, userInfo: [NSLocalizedDescriptionKey: "Un média du montage possède une adresse invalide."]) }
      let asset = AVURLAsset(url: url)
      let mediaType: AVMediaType = kind == "video" ? .video : .audio
      let sourceTracks = try await asset.loadTracks(withMediaType: mediaType)
      guard let sourceTrack = sourceTracks.first else { throw NSError(domain: "BlurrrRenderer", code: 31, userInfo: [NSLocalizedDescriptionKey: "Piste \(kind) introuvable dans \(clip["id"] as? String ?? "média")."]) }
      let sourceStart = number(clip, "sourceStart")
      let sourceEnd = number(clip, "sourceEnd")
      guard sourceStart >= 0, sourceEnd > sourceStart else { throw NSError(domain: "BlurrrRenderer", code: 32, userInfo: [NSLocalizedDescriptionKey: "Plage source invalide."]) }
      let sourceRange = CMTimeRange(start: CMTime(seconds: sourceStart, preferredTimescale: 600), duration: CMTime(seconds: sourceEnd - sourceStart, preferredTimescale: 600))
      let target = composition.addMutableTrack(withMediaType: mediaType, preferredTrackID: kCMPersistentTrackID_Invalid)!
      try target.insertTimeRange(sourceRange, of: sourceTrack, at: CMTime(seconds: start, preferredTimescale: 600))
      if kind == "video" {
        let natural = try await sourceTrack.load(.naturalSize)
        let preferred = try await sourceTrack.load(.preferredTransform)
        let oriented = CGRect(origin: .zero, size: natural).applying(preferred)
        let sx = CGFloat(width) / max(1, oriented.width)
        let sy = CGFloat(height) / max(1, oriented.height)
        let scale = min(sx, sy)
        let tx = (CGFloat(width) - oriented.width * scale) / 2 - oriented.minX * scale
        let ty = (CGFloat(height) - oriented.height * scale) / 2 - oriented.minY * scale
        let fitted = preferred.concatenating(CGAffineTransform(scaleX: scale, y: scale)).concatenating(CGAffineTransform(translationX: tx, y: ty))
        let transform = clip["transform"] as? [String: Any] ?? [:]
        let userScale = CGFloat(max(0.05, min(10, number(transform, "scale", 100) / 100)))
        let rotation = CGFloat(number(transform, "rotation") * .pi / 180)
        let offsetX = CGFloat(number(transform, "x"))
        let offsetY = CGFloat(number(transform, "y"))
        let userTransform = CGAffineTransform(translationX: offsetX, y: offsetY).concatenating(CGAffineTransform(rotationAngle: rotation)).concatenating(CGAffineTransform(scaleX: userScale, y: userScale))
        let opacity = Float(max(0, min(100, number(transform, "opacity", 100))) / 100)
        videoRecords.append((target, start, end, number(clip, "layerOrder"), fitted.concatenating(userTransform), opacity))
      } else {
        let parameters = AVMutableAudioMixInputParameters(track: target)
        let audio = clip["audio"] as? [String: Any] ?? [:]
        let gain = Float(max(0, min(2, number(audio, "volume", 100) / 100)))
        let fadeIn = max(0, min(end - start, number(audio, "fadeIn")))
        let fadeOut = max(0, min(end - start, number(audio, "fadeOut")))
        let clipStart = CMTime(seconds: start, preferredTimescale: 600)
        parameters.setVolume(gain, at: clipStart)
        if fadeIn > 0 {
          parameters.setVolume(0, at: clipStart)
          parameters.setVolumeRamp(fromStartVolume: 0, toEndVolume: gain, timeRange: CMTimeRange(start: clipStart, duration: CMTime(seconds: fadeIn, preferredTimescale: 600)))
        }
        if fadeOut > 0 {
          let fadeStart = CMTime(seconds: max(start, end - fadeOut), preferredTimescale: 600)
          parameters.setVolumeRamp(fromStartVolume: gain, toEndVolume: 0, timeRange: CMTimeRange(start: fadeStart, duration: CMTime(seconds: fadeOut, preferredTimescale: 600)))
        }
        audioParameters.append(parameters)
      }
    }

    guard !videoRecords.isEmpty else { throw NSError(domain: "BlurrrRenderer", code: 33, userInfo: [NSLocalizedDescriptionKey: "Aucune piste vidéo exploitable."]) }
    let boundaries = Array(Set(videoRecords.flatMap { [$0.start, $0.end] })).sorted()
    var instructions: [AVVideoCompositionInstructionProtocol] = []
    if boundaries.count >= 2 {
      for index in 0..<(boundaries.count - 1) {
        let start = boundaries[index]
        let end = boundaries[index + 1]
        if end - start < 0.0001 { continue }
        let active = videoRecords.filter { $0.start < end && $0.end > start }.sorted { $0.order > $1.order }
        if active.isEmpty { continue }
        let instruction = AVMutableVideoCompositionInstruction()
        instruction.timeRange = CMTimeRange(start: CMTime(seconds: start, preferredTimescale: 600), duration: CMTime(seconds: end - start, preferredTimescale: 600))
        instruction.backgroundColor = UIColor.black.cgColor
        instruction.layerInstructions = active.map { record in
          let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: record.track)
          layer.setTransform(record.transform, at: CMTime(seconds: start, preferredTimescale: 600))
          layer.setOpacity(record.opacity, at: CMTime(seconds: start, preferredTimescale: 600))
          return layer
        }
        instructions.append(instruction)
      }
    }
    let videoComposition = AVMutableVideoComposition()
    videoComposition.renderSize = CGSize(width: width, height: height)
    videoComposition.frameDuration = CMTime(value: 1, timescale: CMTimeScale(fps))
    videoComposition.instructions = instructions
    let parentLayer = CALayer()
    let videoLayer = CALayer()
    parentLayer.frame = CGRect(x: 0, y: 0, width: width, height: height)
    videoLayer.frame = parentLayer.frame
    parentLayer.addSublayer(videoLayer)
    for overlay in overlayLayers { parentLayer.addSublayer(overlay) }
    videoComposition.animationTool = AVVideoCompositionCoreAnimationTool(postProcessingAsVideoLayer: videoLayer, in: parentLayer)

    let sessionAsset = composition
    guard let session = AVAssetExportSession(asset: sessionAsset, presetName: AVAssetExportPresetHighestQuality) else { throw NSError(domain: "BlurrrRenderer", code: 34, userInfo: [NSLocalizedDescriptionKey: "Session d’export iOS indisponible."]) }
    let outputURL = FileManager.default.temporaryDirectory.appendingPathComponent("blurrr-timeline-\(UUID().uuidString).mp4")
    session.outputURL = outputURL
    session.outputFileType = .mp4
    session.videoComposition = videoComposition
    if !audioParameters.isEmpty {
      let mix = AVMutableAudioMix()
      mix.inputParameters = audioParameters
      session.audioMix = mix
    }
    session.shouldOptimizeForNetworkUse = true
    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      session.exportAsynchronously {
        switch session.status {
        case .completed: continuation.resume()
        case .failed, .cancelled:
          try? FileManager.default.removeItem(at: outputURL)
          continuation.resume(throwing: session.error ?? NSError(domain: "BlurrrRenderer", code: 35, userInfo: [NSLocalizedDescriptionKey: "L’export du montage iOS a échoué."]))
        default: continuation.resume(throwing: NSError(domain: "BlurrrRenderer", code: 36, userInfo: [NSLocalizedDescriptionKey: "État d’export iOS inattendu."]))
        }
      }
    }
    return ["uri": outputURL.absoluteString, "width": width, "height": height, "durationMs": Int(timelineEnd * 1000)]
  }

}


private extension UIColor {
  convenience init?(hex: String) {
    var value = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
    if value.count == 6 { value = "FF" + value }
    guard value.count == 8, let number = UInt64(value, radix: 16) else { return nil }
    self.init(red: CGFloat((number >> 16) & 255) / 255, green: CGFloat((number >> 8) & 255) / 255, blue: CGFloat(number & 255) / 255, alpha: CGFloat((number >> 24) & 255) / 255)
  }
}
