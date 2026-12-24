//! The virtual flight a session can be. It is a story around the timer: the timer never
//! depends on it, and sessions without one work the same.

use serde::{Deserialize, Serialize};

/// Kept with the flight, so later airport data can't change where an old flight went.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Place {
    /// IATA code.
    pub code: String,
    pub city: String,
    pub name: String,
    pub lat: f64,
    pub lon: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Cabin {
    First,
    Business,
    Premium,
    Economy,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SeatWish {
    Window,
    Middle,
    Aisle,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Flight {
    pub number: String,
    pub airline: String,
    pub airline_name: String,
    pub aircraft: String,
    pub from: Place,
    pub to: Place,
    pub cabin: Cabin,
    pub seat: SeatWish,
    /// Like "23A". Flights from before there were seat maps have none.
    #[serde(default)]
    pub seat_number: Option<String>,
    /// What it sounded like: "cabin", "silent", or the name of a mix.
    #[serde(default)]
    pub sound: Option<String>,
    /// The destination is a surprise until landing.
    #[serde(default)]
    pub mystery: bool,
}

const EARTH_KM: f64 = 6371.0088;

impl Place {
    fn check(&self) -> bool {
        self.code.len() == 3
            && self.code.bytes().all(|b| b.is_ascii_uppercase())
            && (-90.0..=90.0).contains(&self.lat)
            && (-180.0..=180.0).contains(&self.lon)
            && is_short(&self.city, 80)
            && is_short(&self.name, 120)
    }
}

fn is_short(text: &str, most: usize) -> bool {
    !text.is_empty() && text.chars().count() <= most
}

impl Flight {
    pub fn check(&self) -> Result<(), String> {
        if self.from.code == self.to.code {
            return Err("A flight needs two different airports.".into());
        }
        let fine = self.from.check()
            && self.to.check()
            && is_short(&self.number, 8)
            && is_short(&self.airline, 3)
            && is_short(&self.airline_name, 40)
            && is_short(&self.aircraft, 40)
            && self.seat_number.as_ref().is_none_or(|seat| {
                is_short(seat, 4) && seat.bytes().all(|b| b.is_ascii_alphanumeric())
            })
            && self.sound.as_ref().is_none_or(|sound| is_short(sound, 40));
        if fine {
            Ok(())
        } else {
            Err("Something about this flight isn't valid. Choose it again.".into())
        }
    }

    /// The shortest way over the globe, in kilometers.
    pub fn distance_km(&self) -> f64 {
        let (a, b) = (&self.from, &self.to);
        let half = |x: f64, y: f64| ((x - y).to_radians() / 2.0).sin().powi(2);
        let h = half(a.lat, b.lat)
            + a.lat.to_radians().cos() * b.lat.to_radians().cos() * half(a.lon, b.lon);
        2.0 * EARTH_KM * h.sqrt().min(1.0).asin()
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    fn place(code: &str, lat: f64, lon: f64) -> Place {
        Place {
            code: code.into(),
            city: code.into(),
            name: code.into(),
            lat,
            lon,
        }
    }

    pub(crate) fn flight() -> Flight {
        Flight {
            number: "KL9001".into(),
            airline: "KL".into(),
            airline_name: "KLM".into(),
            aircraft: "Boeing 787-9".into(),
            from: place("AMS", 52.3086, 4.7639),
            to: place("JFK", 40.6394, -73.7793),
            cabin: Cabin::Economy,
            seat: SeatWish::Window,
            seat_number: Some("23A".into()),
            sound: Some("cabin".into()),
            mystery: false,
        }
    }

    #[test]
    fn distances_are_great_circles() {
        // Published great-circle distance: about 5,850 km.
        assert!((flight().distance_km() - 5850.0).abs() < 15.0);
        let across = Flight {
            from: place("AAA", 0.0, 179.0),
            to: place("BBB", 0.0, -179.0),
            ..flight()
        };
        assert!((across.distance_km() - 222.4).abs() < 0.5, "the short way");
    }

    #[test]
    fn impossible_flights_are_refused() {
        assert!(flight().check().is_ok());
        let same = Flight {
            to: flight().from,
            ..flight()
        };
        assert!(same.check().is_err());
        let nowhere = Flight {
            to: place("XXX", 91.0, 0.0),
            ..flight()
        };
        assert!(nowhere.check().is_err());
        let code = Flight {
            to: place("<b>", 1.0, 0.0),
            ..flight()
        };
        assert!(code.check().is_err());
        let seat = Flight {
            seat_number: Some("<i>".into()),
            ..flight()
        };
        assert!(seat.check().is_err());
    }

    #[test]
    fn flights_from_before_seat_numbers_still_open() {
        let mut old = serde_json::to_value(flight()).expect("works");
        old.as_object_mut().expect("works").remove("seatNumber");
        let read: Flight = serde_json::from_value(old).expect("works");
        assert_eq!(read.seat_number, None);
        assert!(read.check().is_ok());
    }
}
