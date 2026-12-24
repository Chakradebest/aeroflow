//! What the user can change. Unknown or broken values fall back to the default one by one,
//! so an old or hand-edited settings file never costs the rest of the settings.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::plan::Plan;

macro_rules! choices {
    ($name:ident { $first:ident $(, $other:ident)* $(,)? }) => {
        #[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
        #[serde(rename_all = "camelCase")]
        pub enum $name { #[default] $first $(, $other)* }
    };
}

choices!(Theme {
    DarkGlass,
    LightGlass,
    MidnightAviation,
    DeepOcean,
    Arctic,
    Sunset,
    Fjord,
    Graphite,
    ClearDay,
    Dots,
    Blackout,
    DuckPond,
    Treehouse,
    SpaceCamp,
    GummyBear,
    Mixtape,
    Sticker,
    Chrome,
    Arcade,
    Vinyl,
    Matcha,
    Fig,
    Denim,
    Titanium,
    Ledger,
    IndexTab,
    NightShift,
    Library,
    FountainPen,
    Harbor,
    LargePrint,
    Custom
});
choices!(Surface {
    Liquid,
    Frosted,
    Solid
});
choices!(Motion {
    System,
    Full,
    Reduced
});
choices!(Quality {
    High,
    Low,
    Medium,
    Ultra
});

choices!(Daytime {
    Live,
    Morning,
    Day,
    Sunset,
    Night
});
choices!(MapMode {
    Satellite,
    Map,
    Terrain,
    Minimal,
    Night
});
// How the pictures of the Earth are colored.
choices!(Tone {
    Vivid,
    Natural,
    Mono,
    Midnight,
    Vintage
});

/// Volumes in percent, by the name of the sound. The interface knows the names.
pub type Mix = BTreeMap<String, u32>;

/// A mix that the user made.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SavedMix {
    pub name: String,
    pub sounds: Mix,
}

fn clean_mix(mix: &mut Mix) {
    mix.retain(|name, volume| {
        *volume = (*volume).min(100);
        *volume > 0 && (1..=24).contains(&name.len())
    });
    while mix.len() > 24 {
        mix.pop_last();
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Preferences {
    pub name: String,
    pub theme: Theme,
    /// Replaces the theme's accent. `#rrggbb`, or empty for the theme's own.
    pub accent: String,
    pub custom_background: String,
    pub custom_light: bool,
    pub surface: Surface,
    /// From 0 to 100, like the other shares below.
    pub transparency: u32,
    pub blur: u32,
    pub refraction: u32,
    /// Where the light on the rims comes from, in degrees.
    pub glass_angle: u32,
    pub glass_light: u32,
    pub glass_depth: u32,
    pub glass_dispersion: u32,
    pub glass_splay: u32,
    /// Percent of the usual size.
    pub scale: u32,
    pub motion: Motion,
    pub motion_amount: u32,
    pub earth_quality: Quality,
    pub earth_turns: bool,
    pub earth_clouds: bool,
    pub frame_rate: u32,
    pub sidebar_open: bool,
    pub daily_goal: u32,
    pub weekly_goal: u32,
    /// What Quick start offers first.
    pub quick_plan: Plan,
    pub notifications: bool,
    pub keep_in_tray: bool,
    /// Maps from the internet. Nothing is fetched before the user turns this on.
    pub online: bool,
    /// From 0 to 100.
    pub sound_volume: u32,
    /// Seconds that sounds take to come and go.
    pub sound_fade: u32,
    /// What the Sound library plays.
    pub sound_mix: Mix,
    pub sound_mixes: Vec<SavedMix>,
    /// What a new flight sounds like: "cabin", "silent", or the name of a mix.
    pub flight_sound: String,
    /// Hold the sound while the flight is on hold.
    pub sound_pauses: bool,
    /// Routes and aircraft marked by the user: "AMS-JFK", "787-9".
    pub favorite_routes: Vec<String>,
    pub favorite_aircraft: Vec<String>,
    pub achievements: bool,
    /// Percent of the resolution that `earth_quality` gives.
    pub render_scale: u32,
    pub shadows: bool,
    pub smooth_edges: bool,
    /// Water and glass, when something is pressed or moved.
    pub touch_sounds: bool,
    /// Chimes at take-off, landing and breaks.
    pub moment_sounds: bool,
    pub touch_volume: u32,
    /// Paper flies when a flight lands.
    pub playful: bool,
    /// Lines of the cabin crew, and the card with rules at the start.
    pub crew: bool,
    /// What the Earth looks like in flight and up close, and in the background.
    pub map_mode: MapMode,
    pub map_color: Tone,
    pub daytime: Daytime,
    pub earth_color: Tone,
    pub map_names: bool,
    pub map_borders: bool,
    pub map_roads: bool,
    /// The app icon. The app knows the names.
    pub icon: String,
}

impl Default for Preferences {
    fn default() -> Self {
        Self {
            name: String::new(),
            theme: Theme::default(),
            accent: String::new(),
            custom_background: "#1b1430".into(),
            custom_light: false,
            surface: Surface::default(),
            transparency: 90,
            blur: 20,
            refraction: 75,
            glass_angle: 140,
            glass_light: 80,
            glass_depth: 55,
            glass_dispersion: 35,
            glass_splay: 25,
            scale: 100,
            motion: Motion::default(),
            motion_amount: 100,
            earth_quality: Quality::default(),
            earth_turns: true,
            earth_clouds: true,
            frame_rate: 30,
            sidebar_open: false,
            daily_goal: 120,
            weekly_goal: 600,
            quick_plan: Plan::Countdown { secs: 25 * 60 },
            notifications: true,
            keep_in_tray: true,
            online: false,
            sound_volume: 60,
            sound_fade: 3,
            sound_mix: Mix::new(),
            sound_mixes: Vec::new(),
            flight_sound: "cabin".into(),
            sound_pauses: true,
            favorite_routes: Vec::new(),
            favorite_aircraft: Vec::new(),
            achievements: true,
            render_scale: 100,
            shadows: true,
            smooth_edges: true,
            touch_sounds: true,
            moment_sounds: true,
            touch_volume: 60,
            playful: true,
            crew: true,
            map_mode: MapMode::default(),
            map_color: Tone::default(),
            daytime: Daytime::default(),
            earth_color: Tone::Natural,
            map_names: true,
            map_borders: true,
            map_roads: false,
            icon: "window".into(),
        }
    }
}

fn is_color(text: &str) -> bool {
    text.len() == 7 && text.starts_with('#') && text[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

impl Preferences {
    /// Reads whatever can be read from `value` and keeps the default for the rest.
    pub fn from_value(value: &Value) -> Self {
        let mut known = match serde_json::to_value(Self::default()) {
            Ok(Value::Object(known)) => known,
            _ => Map::new(),
        };
        for (key, given) in value.as_object().into_iter().flatten() {
            let Some(usual) = known.get(key).cloned() else {
                continue;
            };
            known.insert(key.clone(), given.clone());
            if serde_json::from_value::<Self>(Value::Object(known.clone())).is_err() {
                known.insert(key.clone(), usual);
            }
        }
        serde_json::from_value::<Self>(Value::Object(known))
            .unwrap_or_default()
            .within_limits()
    }

    pub fn within_limits(mut self) -> Self {
        let usual = Self::default();
        self.name = self.name.trim().chars().take(40).collect();
        if !is_color(&self.accent) {
            self.accent = usual.accent;
        }
        if !is_color(&self.custom_background) {
            self.custom_background = usual.custom_background;
        }
        for share in [
            &mut self.transparency,
            &mut self.blur,
            &mut self.refraction,
            &mut self.motion_amount,
            &mut self.sound_volume,
            &mut self.glass_light,
            &mut self.glass_depth,
            &mut self.glass_dispersion,
            &mut self.glass_splay,
            &mut self.touch_volume,
        ] {
            *share = (*share).min(100);
        }
        self.glass_angle = self.glass_angle.min(360);
        if !(1..=20).contains(&self.icon.len())
            || !self.icon.bytes().all(|b| b.is_ascii_lowercase())
        {
            self.icon = usual.icon;
        }
        self.scale = self.scale.clamp(80, 150);
        self.frame_rate = self.frame_rate.clamp(15, 144);
        self.daily_goal = self.daily_goal.clamp(5, 18 * 60);
        self.weekly_goal = self.weekly_goal.clamp(5, 7 * 18 * 60);
        self.render_scale = self.render_scale.clamp(50, 150);
        for list in [&mut self.favorite_routes, &mut self.favorite_aircraft] {
            list.retain(|name| (3..=20).contains(&name.len()));
            list.truncate(60);
        }
        self.sound_fade = self.sound_fade.min(15);
        clean_mix(&mut self.sound_mix);
        self.sound_mixes.truncate(40);
        for mix in &mut self.sound_mixes {
            mix.name = mix.name.trim().chars().take(40).collect();
            clean_mix(&mut mix.sounds);
        }
        self.sound_mixes
            .retain(|mix| !mix.name.is_empty() && !mix.sounds.is_empty());
        if self.flight_sound.is_empty() || self.flight_sound.chars().count() > 40 {
            self.flight_sound = usual.flight_sound;
        }
        if self.quick_plan.check().is_err() {
            self.quick_plan = usual.quick_plan;
        }
        self
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn one_bad_value_does_not_cost_the_others() {
        let read = Preferences::from_value(&json!({
            "theme": "sunset",
            "scale": "huge",
            "blur": 900,
            "accent": "red; }",
            "quickPlan": { "kind": "countdown", "secs": -1 },
            "icon": "../window",
            "glassAngle": 720,
            "fromTheFuture": true,
            "dailyGoal": 90
        }));
        assert_eq!(read.theme, Theme::Sunset);
        assert_eq!(read.daily_goal, 90);
        assert_eq!(read.blur, 100);
        assert_eq!((read.glass_angle, read.icon.as_str()), (360, "window"));
        assert_eq!(read.scale, 100);
        assert_eq!(read.accent, "");
        assert_eq!(read.quick_plan, Preferences::default().quick_plan);
    }

    #[test]
    fn what_is_written_reads_back_the_same() {
        let mine = Preferences {
            theme: Theme::Custom,
            accent: "#aabbcc".into(),
            quick_plan: Plan::Open,
            ..Preferences::default()
        };
        let value = serde_json::to_value(&mine).expect("serializes");
        assert_eq!(Preferences::from_value(&value), mine);
    }

    #[test]
    fn mixes_are_kept_within_reason() {
        let read = Preferences::from_value(&json!({
            "soundVolume": 400,
            "soundFade": 99,
            "soundMix": { "rain": 250, "wind": 0, "": 5 },
            "soundMixes": [
                { "name": "  Mine ", "sounds": { "fire": 30 } },
                { "name": "", "sounds": { "fire": 30 } },
                { "name": "Empty", "sounds": {} }
            ]
        }));
        assert_eq!((read.sound_volume, read.sound_fade), (100, 15));
        assert_eq!(read.sound_mix, Mix::from([("rain".into(), 100)]));
        assert_eq!(read.sound_mixes.len(), 1);
        assert_eq!(read.sound_mixes[0].name, "Mine");
    }

    #[test]
    fn nonsense_gives_the_defaults() {
        assert_eq!(
            Preferences::from_value(&json!([1, 2])),
            Preferences::default()
        );
    }
}
