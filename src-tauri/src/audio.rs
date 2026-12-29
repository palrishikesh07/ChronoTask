use rodio::source::{SineWave, Source};
use rodio::{OutputStream, Sink};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

#[derive(Clone)]
pub struct AlarmController {
    stop_flag: Arc<AtomicBool>,
    playing: Arc<AtomicBool>,
}

impl Default for AlarmController {
    fn default() -> Self {
        Self::new()
    }
}

impl AlarmController {
    pub fn new() -> Self {
        Self {
            stop_flag: Arc::new(AtomicBool::new(false)),
            playing: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn stop(&self) {
        self.stop_flag.store(true, Ordering::SeqCst);
        self.playing.store(false, Ordering::SeqCst);
    }

    /// Plays a synthesized ringtone natively via OS audio output (WASAPI / CoreAudio / ALSA).
    /// This bypasses system notification settings and Do Not Disturb so the alarm rings reliably.
    pub fn play(&self, ringtone: &str, volume: f32, repeat: bool) {
        // Stop any previous alarm loop first
        self.stop_flag.store(true, Ordering::SeqCst);
        thread::sleep(Duration::from_millis(60));

        let stop_flag = Arc::clone(&self.stop_flag);
        let playing = Arc::clone(&self.playing);
        stop_flag.store(false, Ordering::SeqCst);
        playing.store(true, Ordering::SeqCst);

        let tone = ringtone.to_string();
        let vol = volume.clamp(0.05, 1.0);

        thread::spawn(move || {
            let output = match OutputStream::try_default() {
                Ok(out) => out,
                Err(e) => {
                    eprintln!("[ChronoTask Audio] No native audio output available: {e}");
                    playing.store(false, Ordering::SeqCst);
                    return;
                }
            };

            let (_stream, stream_handle) = output;
            let sink = match Sink::try_new(&stream_handle) {
                Ok(s) => s,
                Err(e) => {
                    eprintln!("[ChronoTask Audio] Failed to create audio sink: {e}");
                    playing.store(false, Ordering::SeqCst);
                    return;
                }
            };

            let max_loops = if repeat { 24 } else { 1 };
            for i in 0..max_loops {
                if stop_flag.load(Ordering::SeqCst) {
                    break;
                }

                queue_pattern(&sink, &tone, vol);

                // Wait for pattern to finish while staying responsive to stop requests
                while !sink.empty() {
                    if stop_flag.load(Ordering::SeqCst) {
                        sink.stop();
                        playing.store(false, Ordering::SeqCst);
                        return;
                    }
                    thread::sleep(Duration::from_millis(80));
                }

                if repeat && i + 1 < max_loops {
                    for _ in 0..18 {
                        if stop_flag.load(Ordering::SeqCst) {
                            playing.store(false, Ordering::SeqCst);
                            return;
                        }
                        thread::sleep(Duration::from_millis(100));
                    }
                }
            }

            playing.store(false, Ordering::SeqCst);
        });
    }
}

fn push_note(sink: &Sink, freq: f32, dur_ms: u64, pause_ms: u64, vol: f32) {
    let source = SineWave::new(freq)
        .take_duration(Duration::from_millis(dur_ms))
        .fade_in(Duration::from_millis(18))
        .amplify(vol * 0.35);
    sink.append(source);
    if pause_ms > 0 {
        let gap = SineWave::new(0.0)
            .take_duration(Duration::from_millis(pause_ms))
            .amplify(0.0);
        sink.append(gap);
    }
}

fn queue_pattern(sink: &Sink, tone: &str, vol: f32) {
    match tone {
        "warning" => {
            // Distinct gentle double-chime for 10-minute warning
            push_note(sink, 587.33, 180, 90, vol); // D5
            push_note(sink, 880.0, 260, 180, vol); // A5
        }
        "bell" => {
            // Classic resonant bell pulses
            for _ in 0..3 {
                push_note(sink, 783.99, 170, 55, vol); // G5
                push_note(sink, 1046.5, 240, 160, vol); // C6
            }
        }
        "digital" => {
            // Crisp digital watch alarm
            for _ in 0..3 {
                push_note(sink, 1046.5, 90, 55, vol);
                push_note(sink, 1046.5, 90, 55, vol);
                push_note(sink, 1318.5, 110, 210, vol);
            }
        }
        "gong" => {
            // Warm ascending harmonic chime
            push_note(sink, 392.0, 420, 40, vol); // G4
            push_note(sink, 493.88, 420, 40, vol); // B4
            push_note(sink, 587.33, 560, 120, vol); // D5
        }
        "urgent" => {
            // Attention-grabbing triple alarm
            for _ in 0..4 {
                push_note(sink, 987.77, 110, 45, vol); // B5
                push_note(sink, 1318.51, 130, 120, vol); // E6
            }
        }
        _ => {
            // "chime" — bright, pleasant 3-note arpeggio
            push_note(sink, 523.25, 180, 45, vol); // C5
            push_note(sink, 659.25, 180, 45, vol); // E5
            push_note(sink, 783.99, 260, 55, vol); // G5
            push_note(sink, 1046.5, 380, 120, vol); // C6
        }
    }
}
