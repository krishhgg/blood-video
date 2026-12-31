// Decodes a video with AVFoundation, the media system of macOS, and says what came out. open_mac.py judges it.
//
//   swiftc open_mac.swift -o PROGRAM && PROGRAM VIDEO SOUND
//
// It prints one line of JSON, and writes the sound to the file SOUND: 32-bit floating point, one sample of each
// channel in turn. AVFoundation has already left out what the file says is not to be played.
import AVFoundation
import Foundation

struct Failure: Error { let text: String }

/// Reads all of a track. `take` gets each buffer.
func read(_ asset: AVAsset, _ track: AVAssetTrack, _ settings: [String: Any], _ take: (CMSampleBuffer) throws -> Void) throws {
    let reader = try AVAssetReader(asset: asset)
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: settings)
    guard reader.canAdd(output) else { throw Failure(text: "\(track.mediaType.rawValue) cannot be read") }
    reader.add(output)
    guard reader.startReading() else { throw Failure(text: "\(track.mediaType.rawValue) does not start: \(String(describing: reader.error))") }
    while let buffer = output.copyNextSampleBuffer() { try take(buffer) }
    guard reader.status == .completed else { throw Failure(text: "\(track.mediaType.rawValue) stopped: \(String(describing: reader.error))") }
}

func open(_ video: String, _ sound: String) async throws -> [String: Any] {
    let asset = AVURLAsset(url: URL(fileURLWithPath: video))
    let (playable, duration, tracks) = try await asset.load(.isPlayable, .duration, .tracks)
    var said: [String: Any] = ["playable": playable, "seconds": duration.seconds, "tracks": tracks.map { $0.mediaType.rawValue }]
    for track in tracks where track.mediaType == .video {
        var (times, numbers) = ([Double](), [Int]())
        try read(asset, track, [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]) { buffer in
            guard let image = CMSampleBufferGetImageBuffer(buffer) else { return }
            CVPixelBufferLockBaseAddress(image, .readOnly)
            defer { CVPixelBufferUnlockBaseAddress(image, .readOnly) }
            let (middle, width) = (CVPixelBufferGetHeight(image) / 2 * CVPixelBufferGetBytesPerRow(image), CVPixelBufferGetWidth(image))
            let bytes = CVPixelBufferGetBaseAddress(image)!.assumingMemoryBound(to: UInt8.self)
            times.append(CMSampleBufferGetPresentationTimeStamp(buffer).seconds)
            // Eight bars, black for 0 and white for 1, are the number of the picture. This is the green in the middle of each.
            numbers.append((0..<8).reduce(0) { $0 * 2 + (bytes[middle + (width * (2 * $1 + 1) / 16) * 4 + 1] > 127 ? 1 : 0) })
        }
        said["times"] = times
        said["numbers"] = numbers
    }
    for track in tracks where track.mediaType == .audio {
        var (samples, channels) = (Data(), 0)
        let settings: [String: Any] = [AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false]
        try read(asset, track, settings) { buffer in
            guard let block = CMSampleBufferGetDataBuffer(buffer), let format = CMSampleBufferGetFormatDescription(buffer),
                  let basic = CMAudioFormatDescriptionGetStreamBasicDescription(format)?.pointee else { return }
            guard basic.mSampleRate == 48000 else { throw Failure(text: "the sound has \(basic.mSampleRate) samples a second") }
            let (frame, count) = (Int(basic.mBytesPerFrame), CMSampleBufferGetNumSamples(buffer))
            channels = Int(basic.mChannelsPerFrame)
            samples.append(try block.dataBytes().prefix(count * frame))
        }
        try samples.write(to: URL(fileURLWithPath: sound))
        said["channels"] = channels
    }
    return said
}

setvbuf(stdout, nil, _IOLBF, 0)
var said: [String: Any]
do { said = try await open(CommandLine.arguments[1], CommandLine.arguments[2]) }
catch let failure as Failure { said = ["refused": failure.text] }
catch { said = ["refused": "\(error.localizedDescription) (\((error as NSError).domain) \((error as NSError).code))"] }
print(String(decoding: try JSONSerialization.data(withJSONObject: said, options: [.sortedKeys]), as: UTF8.self))
