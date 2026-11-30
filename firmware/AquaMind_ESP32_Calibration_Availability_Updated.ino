#include <Arduino.h>
#include <Wire.h>
#include <Preferences.h>
#include <esp_system.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <math.h>
#include <string.h>

// ============================================================
// AQUAMIND - FULL CALIBRATED ESP32 USB SENSOR FIRMWARE
// ============================================================
// Sequential stable measurements with relay-switched TDS PROBE WIRES:
// BOTH probe wires DISCONNECTED -> settle -> SAVE stable pH ->
// connect BOTH probe wires -> settle -> SAVE stable TDS ->
// disconnect BOTH probe wires -> keep latest readings in RAM.
// USB JSON report every 5 seconds; measurement cycles run independently.
// No pumps, feeding servo or Wi-Fi. USB Serial 115200 baud.
// Two ACTIVE-LOW inputs on a suitable 8-channel relay MODULE:
//   GPIO27 -> IN1 / K1 (first TDS electrode cable conductor)
//   GPIO25 -> IN2 / K2 (second TDS electrode cable conductor)
// IMPORTANT: GPIOs drive module inputs, NOT relay coils directly.
// Relay module coil supply is separate, correctly rated 12V DC.
// DO NOT connect 12V to ESP32 GPIO, the TDS module or electrodes.
//
// CORRECT CONTACT WIRING (NO contacts on BOTH channels):
// TDS board 2-pin PROBE connector conductor 1 -> K1 COM
// K1 NO -> corresponding electrode-side conductor 1
// TDS board 2-pin PROBE connector conductor 2 -> K2 COM
// K2 NO -> corresponding electrode-side conductor 2
// K1 NC and K2 NC: unconnected.
// Do NOT bridge the two electrode conductors together.
// TDS board + ALWAYS connects to ESP32 3V3 (not through relay).
// TDS board - ALWAYS connects to ESP32 GND (not through relay).
// TDS board A ALWAYS connects to GPIO34 (not through relay).
// Keep PH-4502C connections and calibration divider unchanged.
// This electrically disconnects the two probe electrodes during pH
// measurements; it does NOT isolate the powered TDS electronics.
// Confirm with live water tests that this removes pH interference.
// Confirm relay MODULE accepts ESP32 3.3V input and has safe drivers.
// ESP32 sends a report every 5 seconds. The Raspberry Pi website controls
// history recording independently (Live or Timed). The last fully completed
// pH/TDS measurement is reused until the next relay-safe cycle finishes.
// AquaMind v1-compatible optional calibration/measurement metadata:
// *_calibration_configured states whether firmware coefficients are loaded,
// regardless of the latest read. The legacy *_calibrated flags still mean
// a usable calibrated numeric measurement is included in THIS packet.
// measurement_completed_ms / measurement_age_ms identify reused sensor
// snapshots across 5-second reports (not absolute wall-clock timestamps).
// Update the AquaMind backend to accept the optional fields BEFORE flashing.
// Before the first completed cycle, measurement timestamps and values are null.
//
// Verified for this specific calibration/circuit:
// - pH module PO values: pH4.01=3.1547V, pH6.86=2.7030V,
//                     pH9.18=2.3010V (your November 2026 retests).
// - TDS reference: 1000 ppm NaCl / 2000 uS/cm, K=0.98162.
//   Prefer NVS value from aquamind_tds; recover the previously measured
//   0.98162 factor if the NVS entry is missing (explicit recovery setting).
// - IMPORTANT: A recovered K is not a NEW calibration. If the TDS supply
//   voltage, electrode cable, probe, or module changed, recheck against the
//   reference solution before trusting the reported ppm.
// - The TDS polynomial MUST match the calibration sketch exactly.
//
// WIRING: pH PO -> 10k series -> GPIO35 -> 20k to GND.
// At 5V PO, that divider would put ~3.33V on the ESP32 input;
// this gives little margin. Keep PO in safe range; ideally use
// 10k/15k and RE-CHECK calibration if you change the divider.
// Ultrasonic ECHO from a 5V module also MUST be level-shifted.
//
// IMPORTANT: No fake "website integration test mode" is present.
// Calibration flags reflect the configured and available calibration.
// Water height uses physical tank geometry. 32 cm is the MAXIMUM OPERATING
// WATER HEIGHT (100%), not the tank's full physical 46 cm internal depth.
// Older NVS FULL/EMPTY reference points are intentionally not used.
// Warning threshold: 75%; the normal v1 JSON protocol reports only
// water_level_pct, not an extra alarm field. AquaMind website may compare
// water_level_pct < 75 to show a warning once fresh packets arrive.
// Tank interior: length 61 cm, width 30 cm, depth 46 cm.
// Sensor face is 12 cm above the tank rim, giving 58 cm to tank bottom.
// Operational full level is 32 cm above bottom, with sensor-to-water 26 cm.
// A 25 cm sensor-to-water reading indicates 33 cm physically and is capped
// to 32 cm (100%) in processed fields; distance_cm remains the actual reading.
// ============================================================

// Pins for ESP32-WROOM-32 / classic ESP32 DevKit.
constexpr uint8_t PH_PIN = 35;                // ADC1
constexpr uint8_t TDS_PIN = 34;               // ADC1
constexpr uint8_t DS18B20_PIN = 4;
constexpr uint8_t TRIG_PIN = 23;
constexpr uint8_t ECHO_PIN = 18;              // Level-shift 5V echo!
constexpr uint8_t I2C_SDA_PIN = 21;
constexpr uint8_t I2C_SCL_PIN = 22;
constexpr uint8_t SHT40_ADDRESS = 0x44;

// SAME relay pins and ACTIVE-LOW logic as your uploaded relay test.
// Relay #1 switches electrode conductor 1; relay #2 switches conductor 2.
// Both channels MUST be on for any TDS measurement.
constexpr uint8_t RELAY1 = 27;
constexpr uint8_t RELAY2 = 25;
constexpr uint8_t RELAY_ON = LOW;
constexpr uint8_t RELAY_OFF = HIGH;

// Modify stabilization limits only after checking real sensor response.
constexpr unsigned long RELAY_CONTACT_SETTLE_MS = 150UL;
constexpr unsigned long TDS_PROBE_SETTLE_MS = 5000UL;
constexpr unsigned long PH_AFTER_TDS_OFF_MS = 4000UL;
constexpr unsigned long PH_STABILITY_TIMEOUT_MS = 25000UL;
constexpr unsigned long TDS_STABILITY_TIMEOUT_MS = 20000UL;
constexpr unsigned long SAMPLE_SPACING_MS = 1000UL;
constexpr uint8_t REQUIRED_STABLE_SAMPLES = 3;
constexpr float PH_STABILITY_SPAN = 0.05f;       // max-min of 3 pH samples
constexpr float TDS_STABILITY_SPAN_V = 0.020f;  // max-min of 3 V readings
// Relay-safe pH/TDS measurement runs approximately every 30 seconds,
// or longer if stabilization times out; do not cycle the relays every 5s.
constexpr unsigned long MEASUREMENT_PERIOD_MS = 30UL * 1000UL;
constexpr unsigned long REPORT_PERIOD_MS = 5UL * 1000UL;
uint32_t lastReportAtMs = 0;
// Emit a null-valued startup report until the first measurement completes.
//
// Retry intermittent 1-Wire failures before declaring the DS18B20 missing.
constexpr uint8_t WATER_TEMP_READ_ATTEMPTS = 3;
constexpr unsigned long WATER_TEMP_RETRY_MS = 250UL;
unsigned long tdsDisconnectedAtMs = 0;

void disconnectTDS() {
  // OPEN BOTH electrode conductors. TDS board + / - / A stay connected.
  // A short stagger between contact operations avoids unnecessary overlap.
  digitalWrite(RELAY1, RELAY_OFF);
  delay(RELAY_CONTACT_SETTLE_MS);
  digitalWrite(RELAY2, RELAY_OFF);
  delay(RELAY_CONTACT_SETTLE_MS);
  tdsDisconnectedAtMs = millis();
}

void ensureTDSHasBeenOff() {
  const unsigned long offFor = millis() - tdsDisconnectedAtMs;
  if (offFor < PH_AFTER_TDS_OFF_MS) {
    delay(PH_AFTER_TDS_OFF_MS - offFor);
  }
}

void connectTDS() {
  // CLOSE BOTH probe electrode conductors. The TDS board is already powered.
  // The electrodes are not driven until BOTH contacts have closed.
  digitalWrite(RELAY1, RELAY_ON);
  delay(RELAY_CONTACT_SETTLE_MS);
  digitalWrite(RELAY2, RELAY_ON);
  delay(RELAY_CONTACT_SETTLE_MS);
  // Let the conductivity measurement settle after the probe reconnects.
  delay(TDS_PROBE_SETTLE_MS);
}

// pH fit: based on the three pH buffer measurements and retests.
// These are readings at the PO module output, NOT GPIO35 voltage.
constexpr float PH_R_TOP_OHMS = 10000.0f;
constexpr float PH_R_BOTTOM_OHMS = 20000.0f;
constexpr float PH_DIVIDER_RATIO =
    (PH_R_TOP_OHMS + PH_R_BOTTOM_OHMS) / PH_R_BOTTOM_OHMS;
constexpr float PH4_PO_V = 3.1547f;
constexpr float PH7_PO_V = 2.7030f;
constexpr float PH9_PO_V = 2.3010f;
constexpr float PH4_REF = 4.01f;
constexpr float PH7_REF = 6.86f;
constexpr float PH9_REF = 9.18f;

// pH independent retests completed, but the model remains
// specific to this circuit and should be periodically checked.
constexpr bool PH_CALIBRATED = true;

// TDS calibration from an earlier real 1000 ppm NaCl bench calibration:
// Preferences namespace="aquamind_tds", keys "valid"=true and "k".
// The recorded factor from the user's earlier calibration was 0.98162.
// When Preferences lacks the keys, explicitly recover THIS prior factor.
// It must be revalidated with the probe in reference solution if supply,
// probe, interface circuit, or ADC configuration has changed.
// Do not change this number to manufacture a desired ppm reading.
constexpr bool RECOVER_PREVIOUS_TDS_K_IF_NVS_MISSING = true;
constexpr float PREVIOUS_MEASURED_TDS_K = 0.98162f;
constexpr float TDS_PPM_PER_USCM = 0.5f;  // NaCl 500-scale
Preferences calibrationStore;
float tdsCalibrationK = 1.0f;
bool tdsCalibrationLoaded = false;

float computePH(float outputV) {
  if (!isfinite(outputV)) return NAN;
  if (outputV >= PH7_PO_V) {
    return PH7_REF + (outputV - PH7_PO_V) *
        ((PH4_REF - PH7_REF) / (PH4_PO_V - PH7_PO_V));
  }
  return PH7_REF + (outputV - PH7_PO_V) *
      ((PH9_REF - PH7_REF) / (PH9_PO_V - PH7_PO_V));
}

// Written by AquaMind_JSN_SR04T_75pct_Calibration.ino
// The namespace differs from TDS (aquamind_tds), so neither erases the other.
// The user's measured FULL reference (29.95 cm) is below the old 30 cm
// validation limit by 0.05 cm. Accept >=25 cm while warning that a real
// JSN-SR04T may be unstable close to its minimum usable distance.
constexpr float LEVEL_MIN_FULL_REF_CM = 25.0f;
constexpr float LEVEL_MIN_SPAN_CM = 10.0f;
constexpr float LEVEL_MIN_DISTANCE_CM = 20.0f; // practical JSN-SR04T near-field limit varies by model
constexpr float LEVEL_MAX_DISTANCE_CM = 600.0f;
constexpr float LEVEL_LOW_WARNING_PCT = 75.0f;
// PHYSICAL TANK GEOMETRY. Distances must be INNER dimensions.
constexpr float TANK_LENGTH_CM = 61.0f; // useful if volume is added later
constexpr float TANK_WIDTH_CM = 30.0f;
constexpr float TANK_INTERNAL_DEPTH_CM = 46.0f;
// Measured vertical distance from sensor FACE to inside tank rim.
constexpr float SENSOR_ABOVE_RIM_CM = 12.0f;
constexpr float SENSOR_FACE_TO_BOTTOM_CM =
    TANK_INTERNAL_DEPTH_CM + SENSOR_ABOVE_RIM_CM; // 46 + 12 = 58 cm
// Intended maximum water depth, not the 46-cm structural tank depth.
// This maps to 100% and caps the displayed water_height_cm at 32 cm.
constexpr float MAX_OPERATING_WATER_HEIGHT_CM = 32.0f;
constexpr float HEIGHT_GEOMETRY_TOLERANCE_CM = 1.0f;

Preferences levelStore;
float levelEmptyCm = NAN;
float levelFullCm = NAN;
bool levelCalibrationLoaded = false;

void loadLevelCalibration() {
  levelCalibrationLoaded = false;
  if (!levelStore.begin("aquamind_lvl", true)) return;
  float emptyCm = levelStore.getFloat("empty_cm", NAN);
  float fullCm = levelStore.getFloat("full_cm", NAN);
  levelStore.end();
  if (isfinite(emptyCm) && isfinite(fullCm) &&
      fullCm >= LEVEL_MIN_FULL_REF_CM &&
      emptyCm - fullCm >= LEVEL_MIN_SPAN_CM) {
    levelEmptyCm = emptyCm;
    levelFullCm = fullCm;
    levelCalibrationLoaded = true;
  }
}

OneWire oneWire(DS18B20_PIN);
DallasTemperature ds18b20(&oneWire);
// Random per-boot sequence base reduces accidental (sequence, uptime_ms)
// collision with previously saved packets after ESP32 restarts.
uint32_t sampleSequence = 0;

// Processed measurements (NAN becomes JSON null).
float waterTempC = NAN;
float airTempC = NAN;
float humidityRH = NAN;
float phOutputVoltage = NAN;
float phEstimate = NAN;
float tdsVoltage = NAN;
float tdsEstimatePpm = NAN;
float distanceCm = NAN;
float waterHeightCm = NAN;
float waterLevelPct = NAN;

// Sensor-native data for troubleshooting.
float waterTempRawC = NAN;
float shtTemperatureTicks = NAN;
float shtHumidityTicks = NAN;
float ultrasonicEchoUs = NAN;
uint16_t phRawAdc = 0;
uint16_t tdsRawAdc = 0;

// Fault descriptions are only assigned when the actual read indicates them.
const char* waterStatus = "read_error";
const char* waterFault = "not_read";
const char* phFault = nullptr;
const char* tdsFault = nullptr;
const char* ultrasonicStatus = "read_error";
const char* ultrasonicFault = "not_read";
const char* airStatus = "read_error";
const char* airFault = "not_read";
const char* humidityStatus = "read_error";
const char* humidityFault = "not_read";

// A coherent, completed sensor snapshot is published atomically. The USB task
// never sees a half-finished pH/TDS cycle or controls the relay.
struct SensorSnapshot {
  float waterTempC, airTempC, humidityRH, phOutputVoltage, phEstimate;
  float tdsVoltage, tdsEstimatePpm, distanceCm, waterHeightCm, waterLevelPct;
  float waterTempRawC, shtTemperatureTicks, shtHumidityTicks, ultrasonicEchoUs;
  uint16_t phRawAdc, tdsRawAdc;
  const char *waterStatus, *waterFault, *phFault, *tdsFault;
  const char *ultrasonicStatus, *ultrasonicFault;
  const char *airStatus, *airFault, *humidityStatus, *humidityFault;
  uint32_t measurementCompletedMs;
  bool hasMeasurement;
};
SensorSnapshot publishedSnapshot{};
SemaphoreHandle_t snapshotMutex = nullptr;
bool snapshotAvailable = false;

void publishCompletedSnapshot() {
  SensorSnapshot next{};
  next.waterTempC = waterTempC;
  next.airTempC = airTempC;
  next.humidityRH = humidityRH;
  next.phOutputVoltage = phOutputVoltage;
  next.phEstimate = phEstimate;
  next.tdsVoltage = tdsVoltage;
  next.tdsEstimatePpm = tdsEstimatePpm;
  next.distanceCm = distanceCm;
  next.waterHeightCm = waterHeightCm;
  next.waterLevelPct = waterLevelPct;
  next.waterTempRawC = waterTempRawC;
  next.shtTemperatureTicks = shtTemperatureTicks;
  next.shtHumidityTicks = shtHumidityTicks;
  next.ultrasonicEchoUs = ultrasonicEchoUs;
  next.phRawAdc = phRawAdc;
  next.tdsRawAdc = tdsRawAdc;
  next.waterStatus = waterStatus;
  next.waterFault = waterFault;
  next.phFault = phFault;
  next.tdsFault = tdsFault;
  next.ultrasonicStatus = ultrasonicStatus;
  next.ultrasonicFault = ultrasonicFault;
  next.airStatus = airStatus;
  next.airFault = airFault;
  next.humidityStatus = humidityStatus;
  next.humidityFault = humidityFault;
  next.measurementCompletedMs = millis();
  next.hasMeasurement = true;
  if (xSemaphoreTake(snapshotMutex, portMAX_DELAY) == pdTRUE) {
    publishedSnapshot = next;
    snapshotAvailable = true;
    xSemaphoreGive(snapshotMutex);
  }
}

// Initial packet is a real heartbeat, not a fabricated sensor measurement.
// It prevents long relay stabilization at boot from stopping USB telemetry.
void publishStartupSnapshot() {
  SensorSnapshot initial{};
  initial.waterTempC = initial.airTempC = initial.humidityRH = NAN;
  initial.phOutputVoltage = initial.phEstimate = NAN;
  initial.tdsVoltage = initial.tdsEstimatePpm = NAN;
  initial.distanceCm = initial.waterHeightCm = initial.waterLevelPct = NAN;
  initial.waterTempRawC = initial.shtTemperatureTicks = NAN;
  initial.shtHumidityTicks = initial.ultrasonicEchoUs = NAN;
  initial.waterStatus = "read_error";
  initial.waterFault = "not_yet_measured";
  initial.phFault = "not_yet_measured";
  initial.tdsFault = "not_yet_measured";
  initial.ultrasonicStatus = "read_error";
  initial.ultrasonicFault = "not_yet_measured";
  initial.airStatus = initial.humidityStatus = "read_error";
  initial.airFault = initial.humidityFault = "not_yet_measured";
  initial.hasMeasurement = false;
  publishedSnapshot = initial;  // called before sensor task is started
  snapshotAvailable = true;
}

// Function prototypes to keep Arduino's sketch preprocessor predictable.
void readAnalog(uint8_t pin, uint16_t& raw, float& voltageV);
void readWaterTemperature();
void readPH();
bool readStablePH();
void readTDS();
bool readStableTDS();
float calibratedTdsUncorrectedPpm(float voltage, float waterTempC);
void loadTdsCalibration();
void readWaterLevel();
bool validSHT40CRC(uint8_t msb, uint8_t lsb, uint8_t crc);
void readSHT40();
void emitNumber(const char* key, float value, uint8_t digits);
void emitRaw(const char* key, const char* status, float value,
             const char* unit, const char* errorCode, bool integerValue);
void emitJson(const SensorSnapshot& snapshot);
void measurementTask(void* parameter);

// 20 samples per pin: trimmed average of the middle ten.
// analogRead and analogReadMilliVolts perform separate conversions.
void readAnalog(uint8_t pin, uint16_t& raw, float& voltageV) {
  constexpr int COUNT = 20;
  uint16_t counts[COUNT];
  uint32_t millivolts[COUNT];
  for (int i = 0; i < COUNT; ++i) {
    counts[i] = analogRead(pin);
    millivolts[i] = analogReadMilliVolts(pin);
    delay(5);
  }
  for (int i = 0; i < COUNT - 1; ++i) {
    for (int j = i + 1; j < COUNT; ++j) {
      if (counts[j] < counts[i]) {
        uint16_t tmp = counts[i]; counts[i] = counts[j]; counts[j] = tmp;
      }
      if (millivolts[j] < millivolts[i]) {
        uint32_t tmp = millivolts[i]; millivolts[i] = millivolts[j]; millivolts[j] = tmp;
      }
    }
  }
  uint32_t countSum = 0;
  uint32_t mvSum = 0;
  for (int i = 5; i < 15; ++i) {
    countSum += counts[i];
    mvSum += millivolts[i];
  }
  raw = (uint16_t)(countSum / 10);
  voltageV = (mvSum / 10.0f) / 1000.0f;
}

// An ADC near either rail deserves investigation but does NOT prove
// that an analog probe is missing or broken.
const char* adcRailWarning(uint16_t raw) {
  return (raw <= 8 || raw >= 4087) ? "adc_near_rail" : nullptr;
}

void readWaterTemperature() {
  waterTempC = NAN;
  waterTempRawC = NAN;
  waterStatus = "read_error";
  waterFault = "not_read";

  for (uint8_t attempt = 0; attempt < WATER_TEMP_READ_ATTEMPTS; ++attempt) {
    ds18b20.requestTemperatures();
    const float measured = ds18b20.getTempCByIndex(0);
    if (measured == DEVICE_DISCONNECTED_C) {
      waterStatus = "disconnected";
      waterFault = "ds18b20_disconnected";
    } else if (!isfinite(measured) || measured < -55.0f || measured > 125.0f) {
      waterStatus = "read_error";
      waterFault = "invalid_temperature";
    } else {
      waterStatus = "ok";
      waterTempRawC = measured;
      waterFault = nullptr;
      // AquaMind API's processed water temperature range is -10..90 C.
      if (measured >= -10.0f && measured <= 90.0f) {
        waterTempC = measured;
      } else {
        waterFault = "outside_monitoring_range";
      }
      return;
    }

    // Give intermittent sensor wiring/bus startup a chance to recover.
    if (attempt + 1 < WATER_TEMP_READ_ATTEMPTS) {
      delay(WATER_TEMP_RETRY_MS);
      ds18b20.begin();
      ds18b20.setResolution(12);
    }
  }
  // Still disconnected/invalid: water_temp_c stays null, and the
  // temperature-compensated TDS ppm must also remain null (not fabricated).
}

void readPH() {
  float adcVoltage = NAN;
  readAnalog(PH_PIN, phRawAdc, adcVoltage);
  phFault = adcRailWarning(phRawAdc);
  phOutputVoltage = NAN;
  phEstimate = NAN;
  const float output = adcVoltage * PH_DIVIDER_RATIO;
  // Preserve the actual ADC count even if the *estimated* probe
  // voltage is outside the backend's valid 0..5 V range.
  if (isfinite(output) && output >= 0.0f && output <= 5.0f) {
    phOutputVoltage = output;
    phEstimate = computePH(output);
  } else {
    phFault = "ph_output_out_of_range";
  }
}

// Evaluate repeated pH readings while TDS is physically disconnected.
// Only a stable, valid set is committed to the outgoing JSON snapshot.
bool readStablePH() {
  float phWindow[REQUIRED_STABLE_SAMPLES] = {};
  float voltageWindow[REQUIRED_STABLE_SAMPLES] = {};
  uint8_t collected = 0;
  const unsigned long start = millis();

  do {
    readPH();
    const bool valid = phFault == nullptr && isfinite(phEstimate) &&
        phEstimate >= 0.0f && phEstimate <= 14.0f &&
        isfinite(phOutputVoltage);
    if (valid) {
      phWindow[collected] = phEstimate;
      voltageWindow[collected] = phOutputVoltage;
      ++collected;
      if (collected == REQUIRED_STABLE_SAMPLES) {
        float minimum = phWindow[0], maximum = phWindow[0];
        float phSum = 0.0f, voltageSum = 0.0f;
        for (uint8_t i = 0; i < REQUIRED_STABLE_SAMPLES; ++i) {
          if (phWindow[i] < minimum) minimum = phWindow[i];
          if (phWindow[i] > maximum) maximum = phWindow[i];
          phSum += phWindow[i];
          voltageSum += voltageWindow[i];
        }
        if (maximum - minimum <= PH_STABILITY_SPAN) {
          // SAVE pH and pH module voltage; do not read pH again after TDS ON.
          phEstimate = phSum / REQUIRED_STABLE_SAMPLES;
          phOutputVoltage = voltageSum / REQUIRED_STABLE_SAMPLES;
          return true;
        }
        // Sliding window: retain newest two samples.
        for (uint8_t i = 1; i < REQUIRED_STABLE_SAMPLES; ++i) {
          phWindow[i - 1] = phWindow[i];
          voltageWindow[i - 1] = voltageWindow[i];
        }
        collected = REQUIRED_STABLE_SAMPLES - 1;
      }
    } else {
      collected = 0;
      if (phFault == nullptr) phFault = "ph_out_of_range";
    }
    if (millis() - start >= PH_STABILITY_TIMEOUT_MS) break;
    delay(SAMPLE_SPACING_MS);
  } while (true);

  // Do not send an unstable pH as calibrated.
  if (phFault == nullptr) phFault = "ph_not_stable";
  phEstimate = NAN;
  return false;
}

// EXACT same polynomial and temperature-compensation order as the
// 1000 ppm NaCl calibration sketch. IMPORTANT: this is different from
// computing polynomial(voltage / compensation).
float calibratedTdsUncorrectedPpm(float voltage, float waterTempC) {
  if (!isfinite(voltage) || !isfinite(waterTempC) ||
      voltage < 0.0f || voltage > 3.3f) return NAN;
  float ec = 133.42f * voltage * voltage * voltage
           - 255.86f * voltage * voltage
           + 857.39f * voltage;
  float compensation = 1.0f + 0.02f * (waterTempC - 25.0f);
  if (compensation <= 0.0f) return NAN;
  return (ec / compensation) * TDS_PPM_PER_USCM;
}

void loadTdsCalibration() {
  tdsCalibrationLoaded = false;
  tdsCalibrationK = 1.0f;

  // First choice: the actual factor persisted by the 1000 ppm calibration
  // sketch, which takes precedence over the recovery constant below.
  if (calibrationStore.begin("aquamind_tds", true)) {
    const bool markedValid = calibrationStore.getBool("valid", false);
    const float candidate = calibrationStore.getFloat("k", NAN);
    calibrationStore.end();
    if (markedValid && isfinite(candidate) &&
        candidate >= 0.25f && candidate <= 4.0f) {
      tdsCalibrationK = candidate;
      tdsCalibrationLoaded = true;
      return;
    }
  }

  // Explicitly restore the previously measured calibration coefficient when
  // the Preferences entry is missing. This is NOT a substitute for verifying
  // the calibration if the TDS circuit now uses a different supply voltage.
  if (RECOVER_PREVIOUS_TDS_K_IF_NVS_MISSING &&
      isfinite(PREVIOUS_MEASURED_TDS_K) &&
      PREVIOUS_MEASURED_TDS_K >= 0.25f &&
      PREVIOUS_MEASURED_TDS_K <= 4.0f) {
    tdsCalibrationK = PREVIOUS_MEASURED_TDS_K;
    tdsCalibrationLoaded = true;
  }
}

void readTDS() {
  // Paired ADC counts and millivolts are separate ESP32 conversions.
  // Median over multiple reads avoids a single ADC outlier producing raw=0.
  constexpr int N = 21;
  uint16_t counts[N], millivolts[N];
  for (int i = 0; i < N; ++i) {
    counts[i] = analogRead(TDS_PIN);
    millivolts[i] = (uint16_t)analogReadMilliVolts(TDS_PIN);
    delay(15);
  }
  for (int i = 1; i < N; ++i) {
    uint16_t a = counts[i], b = millivolts[i];
    int j = i - 1;
    while (j >= 0 && counts[j] > a) { counts[j + 1] = counts[j]; --j; }
    counts[j + 1] = a;
    j = i - 1;
    while (j >= 0 && millivolts[j] > b) { millivolts[j + 1] = millivolts[j]; --j; }
    millivolts[j + 1] = b;
  }
  tdsRawAdc = counts[N / 2];
  tdsVoltage = millivolts[N / 2] / 1000.0f;
  tdsFault = adcRailWarning(tdsRawAdc);
  tdsEstimatePpm = NAN;
  if (!isfinite(tdsVoltage) || tdsVoltage < 0.0f || tdsVoltage > 3.3f) {
    tdsVoltage = NAN;
    tdsFault = "invalid_tds_voltage";
    return;
  }
  // Raw=0/near-rail means GPIO34 has no usable reading. The ESP32's
  // independent analogReadMilliVolts conversion can still display a small
  // voltage (~0.142 V), so do not report that as measured TDS voltage.
  // Neither the calibration factor nor a longer delay can fix dead wiring.
  if (tdsFault != nullptr) {
    tdsVoltage = NAN;
    return;
  }
  if (!tdsCalibrationLoaded || !isfinite(waterTempC)) return;
  float rawPpm = calibratedTdsUncorrectedPpm(tdsVoltage, waterTempC);
  float correctedPpm = rawPpm * tdsCalibrationK;
  if (isfinite(correctedPpm) && correctedPpm >= 0.0f &&
      correctedPpm <= 100000.0f) {
    tdsEstimatePpm = correctedPpm;
  }
}

// Acquire TDS only AFTER BOTH TDS probe conductors are reconnected.
// The module +, -, and A lines are ALWAYS wired to the ESP32.
// Commit a stable voltage; use saved pH/temp from earlier in the cycle.
bool readStableTDS() {
  float voltageWindow[REQUIRED_STABLE_SAMPLES] = {};
  uint8_t collected = 0;
  const unsigned long start = millis();
  do {
    readTDS();
    const bool valid = tdsFault == nullptr && isfinite(tdsVoltage);
    if (valid) {
      voltageWindow[collected++] = tdsVoltage;
      if (collected == REQUIRED_STABLE_SAMPLES) {
        float minimum = voltageWindow[0], maximum = voltageWindow[0];
        float sum = 0.0f;
        for (uint8_t i = 0; i < REQUIRED_STABLE_SAMPLES; ++i) {
          if (voltageWindow[i] < minimum) minimum = voltageWindow[i];
          if (voltageWindow[i] > maximum) maximum = voltageWindow[i];
          sum += voltageWindow[i];
        }
        if (maximum - minimum <= TDS_STABILITY_SPAN_V) {
          tdsVoltage = sum / REQUIRED_STABLE_SAMPLES;  // SAVE stable TDS voltage
          tdsEstimatePpm = NAN;
          if (!tdsCalibrationLoaded) {
            tdsFault = "tds_calibration_missing";
            return false;
          }
          if (!isfinite(waterTempC)) {
            tdsFault = "water_temperature_missing";
            return false;
          }
          float ppm = calibratedTdsUncorrectedPpm(tdsVoltage, waterTempC)
                    * tdsCalibrationK;
          if (isfinite(ppm) && ppm >= 0.0f && ppm <= 100000.0f) {
            tdsEstimatePpm = ppm;    // SAVE calibrated TDS
            return true;
          }
          tdsFault = "tds_calculation_invalid";
          return false;
        }
        for (uint8_t i = 1; i < REQUIRED_STABLE_SAMPLES; ++i) {
          voltageWindow[i - 1] = voltageWindow[i];
        }
        collected = REQUIRED_STABLE_SAMPLES - 1;
      }
    } else {
      collected = 0;
    }
    if (millis() - start >= TDS_STABILITY_TIMEOUT_MS) break;
    delay(SAMPLE_SPACING_MS);
  } while (true);

  if (tdsFault == nullptr) tdsFault = "tds_not_stable";
  tdsEstimatePpm = NAN;
  return false;
}

void readWaterLevel() {
  distanceCm = waterHeightCm = waterLevelPct = NAN;
  ultrasonicEchoUs = NAN;
  int timedOut = 0;
  constexpr int PINGS = 9;
  constexpr int MIN_GOOD = 6;
  float cm[PINGS];
  unsigned long echoUs[PINGS];
  int n = 0;

  // Sound propagates in AIR, so use SHT40 air temperature when available.
  const float tempAir = isfinite(airTempC) ? airTempC : 27.0f;
  const float speedMps = 331.3f + 0.606f * tempAir;
  for (int i = 0; i < PINGS; ++i) {
    digitalWrite(TRIG_PIN, LOW);
    delayMicroseconds(3);
    digitalWrite(TRIG_PIN, HIGH);
    delayMicroseconds(10);
    digitalWrite(TRIG_PIN, LOW);
    unsigned long echo = pulseIn(ECHO_PIN, HIGH, 45000UL);
    if (echo == 0) {
      ++timedOut;
    } else {
      const float d = echo * speedMps * 0.0001f / 2.0f;
      if (isfinite(d) && d >= LEVEL_MIN_DISTANCE_CM &&
          d <= LEVEL_MAX_DISTANCE_CM) {
        int j = n;
        while (j > 0 && cm[j-1] > d) {
          cm[j] = cm[j-1];
          echoUs[j] = echoUs[j-1];
          --j;
        }
        cm[j] = d;
        echoUs[j] = echo;
        ++n;
      }
    }
    delay(90);  // JSN-SR04T: allow >=60 ms between triggers
  }
  if (n < MIN_GOOD) {
    ultrasonicStatus = timedOut == PINGS ? "timeout" : "read_error";
    ultrasonicFault = timedOut == PINGS ? "echo_timeout" : "insufficient_valid_echoes";
    return;
  }
  const float spread = cm[(3*n)/4] - cm[n/4];
  if (spread > 3.0f) {
    ultrasonicStatus = "read_error";
    ultrasonicFault = "unstable_echo";
    return;
  }

  ultrasonicStatus = "ok";
  ultrasonicFault = nullptr;
  distanceCm = cm[n/2];
  ultrasonicEchoUs = (float)echoUs[n/2];
  // Physical water depth = (12 cm above rim + 46 cm tank depth)
  //                        - measured sensor-to-water distance.
  // The user's target MAX WATER DEPTH is 32 cm, which means 100% at
  // a sensor-to-water distance of 58 - 32 = 26 cm.
  // For example, distance 25 cm gives measured depth 33 cm (1 cm over target),
  // so report water_height_cm=32 and water_level_pct=100; preserve raw
  // distance_cm=25 for visibility. Do not fake an ultrasonic distance.
  const float measuredHeightCm = SENSOR_FACE_TO_BOTTOM_CM - distanceCm;
  if (isfinite(measuredHeightCm) &&
      measuredHeightCm >= -HEIGHT_GEOMETRY_TOLERANCE_CM &&
      measuredHeightCm <= TANK_INTERNAL_DEPTH_CM + HEIGHT_GEOMETRY_TOLERANCE_CM) {
    waterHeightCm = constrain(measuredHeightCm, 0.0f,
                              MAX_OPERATING_WATER_HEIGHT_CM);
    waterLevelPct = constrain(100.0f * waterHeightCm /
        MAX_OPERATING_WATER_HEIGHT_CM, 0.0f, 100.0f);
  } else {
    // Preserve distance for troubleshooting without claiming an impossible height.
    ultrasonicFault = "height_geometry_mismatch";
  }
}

bool validSHT40CRC(uint8_t msb, uint8_t lsb, uint8_t crc) {
  uint8_t result = 0xFF;
  uint8_t bytes[2] = {msb, lsb};
  for (uint8_t i = 0; i < 2; ++i) {
    result ^= bytes[i];
    for (uint8_t bit = 0; bit < 8; ++bit) {
      result = (result & 0x80)
          ? (uint8_t)((result << 1) ^ 0x31)
          : (uint8_t)(result << 1);
    }
  }
  return result == crc;
}

void readSHT40() {
  airTempC = humidityRH = NAN;
  shtTemperatureTicks = shtHumidityTicks = NAN;
  Wire.beginTransmission(SHT40_ADDRESS);
  Wire.write(0xFD);
  uint8_t rc = Wire.endTransmission();
  if (rc != 0) {
    bool noAck = (rc == 2 || rc == 3);
    airStatus = humidityStatus = noAck ? "disconnected" : "read_error";
    airFault = humidityFault = noAck ? "sht40_no_ack" : "sht40_i2c_error";
    return;
  }
  delay(12);
  if (Wire.requestFrom(SHT40_ADDRESS, (uint8_t)6) != 6) {
    airStatus = humidityStatus = "read_error";
    airFault = humidityFault = "sht40_short_read";
    return;
  }
  uint8_t tMSB = Wire.read(), tLSB = Wire.read(), tCRC = Wire.read();
  uint8_t hMSB = Wire.read(), hLSB = Wire.read(), hCRC = Wire.read();
  if (validSHT40CRC(tMSB, tLSB, tCRC)) {
    uint16_t rawT = ((uint16_t)tMSB << 8) | tLSB;
    shtTemperatureTicks = rawT;
    airStatus = "ok";
    airFault = nullptr;
    float measured = -45.0f + 175.0f * rawT / 65535.0f;
    if (measured >= -50.0f && measured <= 90.0f) airTempC = measured;
    else airFault = "outside_monitoring_range";
  } else {
    airStatus = "read_error";
    airFault = "sht40_temperature_crc";
  }
  if (validSHT40CRC(hMSB, hLSB, hCRC)) {
    uint16_t rawH = ((uint16_t)hMSB << 8) | hLSB;
    shtHumidityTicks = rawH;
    humidityRH = constrain(-6.0f + 125.0f * rawH / 65535.0f,
                           0.0f, 100.0f);
    humidityStatus = "ok";
    humidityFault = nullptr;
  } else {
    humidityStatus = "read_error";
    humidityFault = "sht40_humidity_crc";
  }
}

void emitNumber(const char* key, float value, uint8_t digits) {
  Serial.print('"'); Serial.print(key); Serial.print("\":");
  if (!isfinite(value)) Serial.print("null");
  else Serial.print(value, digits);
}

void emitRaw(const char* key, const char* status, float value,
             const char* unit, const char* errorCode, bool integerValue) {
  Serial.print('"'); Serial.print(key); Serial.print("\":{");
  Serial.print("\"status\":\""); Serial.print(status); Serial.print("\",");
  Serial.print("\"value\":");
  if (strcmp(status, "ok") != 0 || !isfinite(value)) {
    Serial.print("null");
  } else if (integerValue) {
    Serial.print((uint32_t)(value + 0.5f));
  } else {
    Serial.print(value, 2);
  }
  Serial.print(",\"unit\":\""); Serial.print(unit); Serial.print('"');
  if (errorCode != nullptr) {
    Serial.print(",\"error_code\":\"");
    Serial.print(errorCode); Serial.print('"');
  }
  Serial.print('}');
}

void emitJson(const SensorSnapshot& snapshot) {
  const auto waterTempC = snapshot.waterTempC;
  const auto airTempC = snapshot.airTempC;
  const auto humidityRH = snapshot.humidityRH;
  const auto phOutputVoltage = snapshot.phOutputVoltage;
  const auto phEstimate = snapshot.phEstimate;
  const auto tdsVoltage = snapshot.tdsVoltage;
  const auto tdsEstimatePpm = snapshot.tdsEstimatePpm;
  const auto distanceCm = snapshot.distanceCm;
  const auto waterHeightCm = snapshot.waterHeightCm;
  const auto waterLevelPct = snapshot.waterLevelPct;
  const auto waterTempRawC = snapshot.waterTempRawC;
  const auto shtTemperatureTicks = snapshot.shtTemperatureTicks;
  const auto shtHumidityTicks = snapshot.shtHumidityTicks;
  const auto ultrasonicEchoUs = snapshot.ultrasonicEchoUs;
  const auto phRawAdc = snapshot.phRawAdc;
  const auto tdsRawAdc = snapshot.tdsRawAdc;
  const auto waterStatus = snapshot.waterStatus;
  const auto waterFault = snapshot.waterFault;
  const auto phFault = snapshot.phFault;
  const auto tdsFault = snapshot.tdsFault;
  const auto ultrasonicStatus = snapshot.ultrasonicStatus;
  const auto ultrasonicFault = snapshot.ultrasonicFault;
  const auto airStatus = snapshot.airStatus;
  const auto airFault = snapshot.airFault;
  const auto humidityStatus = snapshot.humidityStatus;
  const auto humidityFault = snapshot.humidityFault;

  Serial.print("{\"type\":\"aquamind_sensor\",\"schema_version\":1,");
  Serial.print("\"device_id\":\"esp32-devkit-01\",\"sequence\":");
  if (sampleSequence > 2147483647UL) sampleSequence = 0;
  Serial.print(sampleSequence++);
  const uint32_t reportAtMs = millis();
  Serial.print(",\"uptime_ms\":"); Serial.print(reportAtMs);
  Serial.print(",\"measurement_completed_ms\":");
  if (snapshot.hasMeasurement) Serial.print(snapshot.measurementCompletedMs);
  else Serial.print("null");
  Serial.print(",\"measurement_age_ms\":");
  if (snapshot.hasMeasurement) {
    Serial.print((uint32_t)(reportAtMs - snapshot.measurementCompletedMs));
  } else Serial.print("null");

  Serial.print(','); emitNumber("water_temp_c", waterTempC, 2);
  Serial.print(','); emitNumber("ph_voltage_v", phOutputVoltage, 3);
  bool phValid = PH_CALIBRATED && phFault == nullptr &&
                 isfinite(phEstimate) &&
                 phEstimate >= 0.0f && phEstimate <= 14.0f;
  Serial.print(",\"ph_calibration_configured\":");
  Serial.print(PH_CALIBRATED ? "true" : "false");
  Serial.print(",\"ph_calibrated\":");
  Serial.print(phValid ? "true" : "false");
  Serial.print(','); emitNumber("ph", phValid ? phEstimate : NAN, 2);
  Serial.print(','); emitNumber("tds_voltage_v", tdsVoltage, 3);
  bool tdsValid = tdsCalibrationLoaded && tdsFault == nullptr &&
                  isfinite(tdsEstimatePpm) &&
                  tdsEstimatePpm >= 0.0f && tdsEstimatePpm <= 100000.0f;
  Serial.print(",\"tds_calibration_configured\":");
  Serial.print(tdsCalibrationLoaded ? "true" : "false");
  Serial.print(",\"tds_calibrated\":");
  Serial.print(tdsValid ? "true" : "false");
  Serial.print(','); emitNumber("tds_ppm", tdsValid ? tdsEstimatePpm : NAN, 0);
  Serial.print(','); emitNumber("distance_cm", distanceCm, 2);
  Serial.print(','); emitNumber("water_height_cm", waterHeightCm, 2);
  Serial.print(','); emitNumber("water_level_pct", waterLevelPct, 2);
  Serial.print(','); emitNumber("air_temp_c", airTempC, 2);
  Serial.print(','); emitNumber("humidity_pct", humidityRH, 2);

  Serial.print(",\"raw_readings\":{");
  emitRaw("ph", !snapshot.hasMeasurement ? "not_sampled" : phFault == nullptr ? "ok" : "read_error",
          phRawAdc, "adc_count", phFault, true);
  Serial.print(',');
  emitRaw("tds", !snapshot.hasMeasurement ? "not_sampled" : tdsFault == nullptr ? "ok" : "read_error",
          tdsRawAdc, "adc_count", tdsFault, true);
  Serial.print(',');
  emitRaw("water_temperature", waterStatus, waterTempRawC,
          "celsius", waterFault, false);
  Serial.print(',');
  emitRaw("ultrasonic", ultrasonicStatus, ultrasonicEchoUs,
          "microseconds", ultrasonicFault, true);
  Serial.print(',');
  emitRaw("air_temperature", airStatus, shtTemperatureTicks,
          "sensor_ticks", airFault, true);
  Serial.print(',');
  emitRaw("humidity", humidityStatus, shtHumidityTicks,
          "sensor_ticks", humidityFault, true);
  Serial.println("}}");
}

void setup() {
  // Active-LOW inputs: latch BOTH electrode contacts OFF before setting
  // pin modes. Some relay boards have startup input transients; check that
  // both contacts really remain open while ESP32 resets.
  digitalWrite(RELAY1, RELAY_OFF);
  digitalWrite(RELAY2, RELAY_OFF);
  pinMode(RELAY1, OUTPUT);
  pinMode(RELAY2, OUTPUT);
  disconnectTDS();

  Serial.begin(115200);
  delay(800);
  Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN);
  Wire.setClock(100000);
  analogReadResolution(12);
  analogSetPinAttenuation(PH_PIN, ADC_11db);
  analogSetPinAttenuation(TDS_PIN, ADC_11db);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  digitalWrite(TRIG_PIN, LOW);
  ds18b20.begin();
  ds18b20.setResolution(12);
  loadTdsCalibration();
  // Legacy water-level NVS full/empty calibration is ignored for this tank.
  sampleSequence = esp_random() % 1000000000UL;
  snapshotMutex = xSemaphoreCreateMutex();
  if (snapshotMutex == nullptr) {
    // Cannot safely publish sensor data without the mutex.
    while (true) delay(1000);
  }
  publishStartupSnapshot();
  // Schedule the first report immediately; subsequent ones every 5 seconds.
  lastReportAtMs = millis() - REPORT_PERIOD_MS;
  // The measurement task runs independently of the 5-second USB transmitter.
  // 8192-byte stack is intentionally generous for the sensor read operations.
  BaseType_t created = xTaskCreatePinnedToCore(
      measurementTask, "aquamind-sensors", 8192, nullptr, 1,
      nullptr, 0);
  if (created != pdPASS) while (true) delay(1000);
  // Only complete JSON objects on USB; no relay-test debug strings.
  // Restores previously measured K=0.98162 only if TDS NVS is absent.
  // Verify K using reference fluid after changing electrode switching wiring.
  // tds_calibration_configured reports that the saved calibration
  // coefficient is loaded, even if the current measurement is missing.
  // Legacy tds_calibrated remains true ONLY for stable valid ppm.
  // A zero TDS ADC still produces tds_calibrated=false/tds_ppm=null.
  // Water-level percentage reaches 100% at the 32 cm operating maximum.
}

void measurementTask(void* parameter) {
  (void)parameter;
  while (true) {
  const unsigned long cycleStart = millis();

  // PH FIRST. Both TDS probe conductors are OPEN throughout pH stabilization.
  ensureTDSHasBeenOff();
  readWaterTemperature();           // saved water temp for TDS correction
  readSHT40();                    // saved air temperature and RH
  readWaterLevel();               // saved ultrasonic water level
  readStablePH();                 // SAVE pH snapshot only if stable

  // TDS SECOND. Reconnect BOTH electrode contacts; settle; stabilize.
  connectTDS();
  readStableTDS();                // SAVE TDS snapshot only if stable
  disconnectTDS();               // OPEN both probe contacts for next pH cycle

  // Publish all values together only AFTER disconnecting the TDS electrodes.
  publishCompletedSnapshot();

  // Start-to-start target of 30 seconds. If stabilization takes longer,
  // the next cycle begins immediately. Both relays remain OFF during idle.
  // Subtraction is rollover-safe for both scheduling intervals.
  const unsigned long elapsed = millis() - cycleStart;
  if (elapsed < MEASUREMENT_PERIOD_MS) {
    delay(MEASUREMENT_PERIOD_MS - elapsed);
  }
  } // while measurement task is running
}

void loop() {
  // Each 5-second report is a new USB packet, even when the last complete
  // relay-safe pH/TDS reading has not changed. Packet fields strictly follow
  // AquaMind v1 backend schema plus optional calibrated/configured and
  // measurement-age fields. The backend must be updated before flashing.
  const uint32_t now = millis();
  if ((uint32_t)(now - lastReportAtMs) < REPORT_PERIOD_MS) {
    delay(10);
    return;
  }
  SensorSnapshot snapshot{};
  bool ready = false;
  if (xSemaphoreTake(snapshotMutex, pdMS_TO_TICKS(100)) == pdTRUE) {
    ready = snapshotAvailable;
    if (ready) snapshot = publishedSnapshot;
    xSemaphoreGive(snapshotMutex);
  }
  if (!ready) {
    // This should only happen if snapshot synchronization failed.
    delay(10);
    return;
  }
  lastReportAtMs = now;
  emitJson(snapshot);
}
