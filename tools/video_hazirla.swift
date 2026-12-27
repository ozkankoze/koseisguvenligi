// Video hazırlama yardımcısı (macOS; ek kurulum gerekmez, yalnızca Xcode komut satırı araçları).
// Doğrudan çalıştırmayın: python3 tools/video.py hazirla ... komutu kullanır. Özgün dosya yalnızca okunur.
//   swift video_hazirla.swift bilgi  <kaynak>
//   swift video_hazirla.swift kare   <kaynak> <cikti.png> <saniye>
//   swift video_hazirla.swift kopya  <kaynak> <cikti.mp4>                     (yeniden sıkıştırmadan, web'e uygun sıralama)
//   swift video_hazirla.swift kucult <kaynak> <cikti.mp4> <yukseklik> <kbps>  (H.264 + AAC)
import AVFoundation
import AppKit

func dur(_ m: String) -> Never { FileHandle.standardError.write((m + "\n").data(using: .utf8)!); exit(1) }
let a = CommandLine.arguments
guard a.count >= 3 else { dur("eksik parametre") }
let asset = AVURLAsset(url: URL(fileURLWithPath: a[2]))
guard let vt = asset.tracks(withMediaType: .video).first else { dur("video izi bulunamadı: \(a[2])") }
let at = asset.tracks(withMediaType: .audio).first
let boyut = vt.naturalSize.applying(vt.preferredTransform)
let gen = abs(boyut.width), yuk = abs(boyut.height)

func fourcc(_ t: AVAssetTrack) -> String {
    guard let d = t.formatDescriptions.first else { return "" }
    let c = CMFormatDescriptionGetMediaSubType(d as! CMFormatDescription)
    return String([24, 16, 8, 0].map { Character(UnicodeScalar(UInt8((c >> $0) & 255))) })
}

switch a[1] {
case "bilgi":
    let o: [String: Any] = ["sure": CMTimeGetSeconds(asset.duration), "genislik": Int(gen), "yukseklik": Int(yuk),
                            "video": fourcc(vt), "ses": at.map(fourcc) ?? "", "kbps": Int(vt.estimatedDataRate / 1000)]
    print(String(data: try! JSONSerialization.data(withJSONObject: o), encoding: .utf8)!)

case "kare":
    let g = AVAssetImageGenerator(asset: asset)
    g.appliesPreferredTrackTransform = true
    g.requestedTimeToleranceBefore = .zero; g.requestedTimeToleranceAfter = .zero
    let im = try! g.copyCGImage(at: CMTime(seconds: Double(a[4])!, preferredTimescale: 600), actualTime: nil)
    try! NSBitmapImageRep(cgImage: im).representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[3]))

case "kopya":
    guard let e = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetPassthrough) else { dur("dışa aktarılamadı") }
    e.outputURL = URL(fileURLWithPath: a[3]); e.outputFileType = .mp4; e.shouldOptimizeForNetworkUse = true
    e.metadata = []
    let s = DispatchSemaphore(value: 0); e.exportAsynchronously { s.signal() }; s.wait()
    if e.status != .completed { dur("kopyalama hatası: \(String(describing: e.error))") }

case "kucult":
    let h = Int(a[4])! / 2 * 2, w = Int((gen / yuk * CGFloat(h)).rounded()) / 2 * 2, bit = Int(a[5])! * 1000
    let r = try! AVAssetReader(asset: asset)
    let vo = AVAssetReaderTrackOutput(track: vt, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange])
    r.add(vo)
    let wr = try! AVAssetWriter(outputURL: URL(fileURLWithPath: a[3]), fileType: .mp4)
    wr.shouldOptimizeForNetworkUse = true
    let vi = AVAssetWriterInput(mediaType: .video, outputSettings: [
        AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: w, AVVideoHeightKey: h,
        AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: bit, AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
                                          AVVideoMaxKeyFrameIntervalDurationKey: 2, AVVideoH264EntropyModeKey: AVVideoH264EntropyModeCABAC]])
    vi.expectsMediaDataInRealTime = false; vi.transform = vt.preferredTransform
    wr.add(vi)
    var ciftler: [(AVAssetWriterInput, AVAssetReaderOutput)] = [(vi, vo)]
    if let at = at {
        let ao = AVAssetReaderTrackOutput(track: at, outputSettings: [AVFormatIDKey: kAudioFormatLinearPCM])
        r.add(ao)
        let ai = AVAssetWriterInput(mediaType: .audio, outputSettings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 96000])
        ai.expectsMediaDataInRealTime = false
        wr.add(ai); ciftler.append((ai, ao))
    }
    guard r.startReading(), wr.startWriting() else { dur("kodlama başlatılamadı") }
    wr.startSession(atSourceTime: .zero)
    let grup = DispatchGroup()
    for (n, (i, o)) in ciftler.enumerated() {
        grup.enter(); var bitti = false
        i.requestMediaDataWhenReady(on: DispatchQueue(label: "iz\(n)")) {
            while i.isReadyForMoreMediaData && !bitti {
                if let s = o.copyNextSampleBuffer() { i.append(s) } else { bitti = true; i.markAsFinished(); grup.leave() }
            }
        }
    }
    grup.wait()
    let s = DispatchSemaphore(value: 0); wr.finishWriting { s.signal() }; s.wait()
    if wr.status != .completed || r.status == .failed { dur("kodlama hatası: \(String(describing: wr.error ?? r.error))") }

default: dur("bilinmeyen işlem: \(a[1])")
}
