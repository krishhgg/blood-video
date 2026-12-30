// Asks AVFoundation, which QuickTime Player and Safari's native controls are built on, what it does with the files.
//
//   swift pkg/encode_frames/players/quicktime.swift FILE...
//
// It only reports. Nothing is counted as wrong, because a refusal is an answer too.
import AVFoundation
import Foundation

func report(_ path: String) async {
    let asset = AVURLAsset(url: URL(fileURLWithPath: path))
    var line = (path as NSString).lastPathComponent + ": "
    do {
        let (playable, readable, duration, tracks) = try await asset.load(.isPlayable, .isReadable, .duration, .tracks)
        line += "playable \(playable), readable \(readable), lasts \(CMTimeGetSeconds(duration)) s, tracks \(tracks.map { $0.mediaType.rawValue })"
        for track in tracks {
            let reader = try AVAssetReader(asset: asset)
            let settings: [String: Any] = track.mediaType == .video
                ? [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
                : [AVFormatIDKey: kAudioFormatLinearPCM]
            let output = AVAssetReaderTrackOutput(track: track, outputSettings: settings)
            guard reader.canAdd(output) else { line += "; \(track.mediaType.rawValue) cannot be read"; continue }
            reader.add(output)
            reader.startReading()
            var samples = 0
            while let buffer = output.copyNextSampleBuffer() { samples += CMSampleBufferGetNumSamples(buffer) }
            line += "; \(track.mediaType.rawValue): \(samples) decoded" + (reader.status == .completed ? "" : ", then \(String(describing: reader.error))")
        }
    } catch {
        line += "refused: \(error.localizedDescription) (\((error as NSError).domain) \((error as NSError).code))"
    }
    print(line)
}

let system = ProcessInfo.processInfo.operatingSystemVersionString
print("== AVFoundation on macOS \(system)")
for path in CommandLine.arguments.dropFirst() { await report(path) }
