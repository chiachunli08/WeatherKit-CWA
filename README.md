# WeatherKit CWA

Apple WeatherKit compatible rewrite service with Taiwan Central Weather Administration (CWA) OpenData support.

This fork changes the default weather data provider from China-oriented providers to Taiwan CWA OpenData. It keeps the original WeatherKit response format and injects CWA weather data into WeatherKit-compatible responses.

## Features

- Replaces weather data for Taiwan (`TW`) by default.
- Uses Taiwan CWA OpenData as the default weather provider.
- Preserves the existing WeatherKit flatbuffer response flow.
- Supports current weather, hourly forecast, and daily forecast injection.
- Keeps existing providers available: WeatherKit, ColorfulClouds, and QWeather.
- Adds configurable CWA dataset IDs and host.

## CWA Data Sources

Default datasets:

- Current weather: `O-A0003-001`
- Forecast weather: `F-D0047-089`

Provider website:

- https://opendata.cwa.gov.tw/

Developer manual:

- https://opendata.cwa.gov.tw/devManual/instruction

## Required API Key

You need a CWA OpenData Authorization key.

Set it through the generated module/plugin arguments or persistent settings:

```text
API.CWA.Token=CWA-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
```

Do not commit your private API key into this repository.

## Configuration

Default weather settings are now:

```json
{
  "Weather": {
    "Replace": ["TW"],
    "Provider": "CWA"
  },
  "API": {
    "CWA": {
      "Host": "opendata.cwa.gov.tw",
      "Datasets": {
        "Current": "O-A0003-001",
        "Forecast": "F-D0047-089"
      }
    }
  }
}
```

Available weather providers:

- `WeatherKit`: do not replace WeatherKit weather data.
- `ColorfulClouds`: use ColorfulClouds weather data.
- `QWeather`: use QWeather weather data.
- `CWA`: use Taiwan Central Weather Administration OpenData.

## What CWA Currently Replaces

- `currentWeather`
- `forecastHourly`
- `forecastDaily`

The original WeatherKit data is still used as the base response. When CWA does not provide a field, the existing merge behavior keeps the original WeatherKit field where possible.

## Build

Install dependencies:

```bash
npm install
```

Build the project:

```bash
npm run build
```

Build argument files:

```bash
npm run build:args
```

Run development build:

```bash
npm run dev
```

## Deploy

Cloudflare Workers:

```bash
npm run deploy:wrangler
```

Vercel:

```bash
npm run deploy:vercel
```

## Changed Files

- `src/class/CWA.mjs`: new CWA provider implementation.
- `src/process/Response.mjs`: injects CWA provider into WeatherKit response processing.
- `src/function/database.mjs`: changes default weather provider to CWA for Taiwan.
- `src/function/providerNameToLogo.mjs`: adds CWA provider logo mapping.
- `arguments-builder-full.config.ts`: adds CWA settings to generated arguments.
- `src/types.d.ts`: adds CWA settings and provider types.

## Verification Performed

The CWA API key was tested against the default datasets:

- `O-A0003-001`: returned current observation stations successfully.
- `F-D0047-089`: returned forecast locations successfully.

Verified CWA fields include:

- Current observation time and WGS84 station coordinates.
- Current weather, temperature, relative humidity, air pressure, wind direction, wind speed, and precipitation.
- Forecast temperature, apparent temperature, relative humidity, wind speed, wind direction, probability of precipitation, and weather condition.

The local environment used for this change did not have `node`, `npm`, or `gh` installed, so a full JavaScript build and GitHub CLI publish could not be executed there.

## Limitations

- CWA does not provide every WeatherKit field. Missing fields are intentionally left for the original WeatherKit response to preserve compatibility.
- Next-hour minute precipitation is not replaced by CWA in this implementation.
- Air quality still uses the existing project providers and algorithms.
- Forecast parsing supports CWA JSON structures used by the default datasets above.

## License

This project follows the upstream repository license.
