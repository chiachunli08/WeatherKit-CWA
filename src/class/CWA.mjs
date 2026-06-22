import { Console, fetch } from "@nsnanocat/util";
import Weather from "./Weather.mjs";
import providerNameToLogo from "../function/providerNameToLogo.mjs";

export default class CWA {
    constructor(parameters, token, host = "opendata.cwa.gov.tw", datasets = {}) {
        this.Name = "CWA";
        this.Version = "1.0.0";
        Console.log(`🟧 ${this.Name} v${this.Version}`);
        this.endpoint = `https://${host}/api/v1/rest/datastore`;
        this.token = token;
        this.version = parameters.version;
        this.language = parameters.language;
        this.latitude = parameters.latitude;
        this.longitude = parameters.longitude;
        this.country = parameters.country;
        this.datasets = {
            current: datasets?.Current || "O-A0003-001",
            forecast: datasets?.Forecast || "F-D0047-089",
        };
    }

    #cache = {};

    async WeatherNow() {
        Console.info("☑️ CWA WeatherNow");
        if (this.country !== "TW") return;

        let currentWeather;
        try {
            const body = await this.#FetchDataset(this.datasets.current);
            const station = this.#Nearest(this.#GetStations(body));
            if (!station) throw Error("No station found");

            const element = station.WeatherElement ?? station.weatherElement ?? {};
            const timeStamp = (Date.now() / 1000) | 0;
            const reportedTime = this.#ToTimestamp(station.ObsTime?.DateTime ?? station.obsTime?.DateTime ?? station.ObsTime?.obsTime ?? station.obsTime?.obsTime) || timeStamp;
            currentWeather = {
                metadata: this.#Metadata(timeStamp, reportedTime, "STATION"),
                conditionCode: Weather.ConvertWeatherCode(this.#Value(element.Weather ?? element.weather)),
                humidity: this.#Number(element.RelativeHumidity ?? element.relativeHumidity),
                perceivedPrecipitationIntensity: this.#Number(element.Now?.Precipitation ?? element.now?.precipitation ?? element.Precipitation ?? element.precipitation),
                precipitationIntensity: this.#Number(element.Now?.Precipitation ?? element.now?.precipitation ?? element.Precipitation ?? element.precipitation),
                pressure: this.#Number(element.AirPressure ?? element.airPressure),
                temperature: this.#Number(element.AirTemperature ?? element.airTemperature),
                visibility: this.#Visibility(element.VisibilityDescription ?? element.visibilityDescription),
                windDirection: this.#WindDirection(element.WindDirection ?? element.windDirection),
                windGust: this.#Number(element.GustInfo?.PeakGustSpeed ?? element.gustInfo?.peakGustSpeed),
                windSpeed: this.#Number(element.WindSpeed ?? element.windSpeed),
            };
        } catch (error) {
            Console.error(`CWA WeatherNow: ${error}`);
        } finally {
            Console.info("✅ CWA WeatherNow");
        }
        return currentWeather;
    }

    async Hourly() {
        Console.info("☑️ CWA Hourly");
        if (this.country !== "TW") return;

        let forecastHourly;
        try {
            const body = await this.#FetchDataset(this.datasets.forecast);
            const location = this.#Nearest(this.#GetForecastLocations(body));
            if (!location) throw Error("No forecast location found");

            const hours = this.#ForecastItems(location).map(item => ({
                conditionCode: Weather.ConvertWeatherCode(item.wx),
                forecastStart: item.start,
                forecastEnd: item.end,
                humidity: item.rh,
                precipitationChance: item.pop,
                temperature: item.t,
                temperatureApparent: item.at,
                windDirection: this.#WindDirection(item.wd),
                windSpeed: item.ws,
            }));
            const timeStamp = (Date.now() / 1000) | 0;
            forecastHourly = {
                metadata: this.#Metadata(timeStamp, hours?.[0]?.forecastStart || timeStamp, "MODELED"),
                hours,
            };
        } catch (error) {
            Console.error(`CWA Hourly: ${error}`);
        } finally {
            Console.info("✅ CWA Hourly");
        }
        return forecastHourly;
    }

    async Daily() {
        Console.info("☑️ CWA Daily");
        if (this.country !== "TW") return;

        let forecastDaily;
        try {
            const forecastHourly = await this.Hourly();
            const days = Object.values(
                (forecastHourly?.hours ?? []).reduce((groups, hour) => {
                    const date = this.#TaipeiDateKey(hour.forecastStart);
                    groups[date] ??= [];
                    groups[date].push(hour);
                    return groups;
                }, {}),
            ).map(hours => {
                const forecastStart = this.#StartOfTaipeiDay(hours[0].forecastStart);
                const temperatures = hours.map(hour => hour.temperature).filter(Number.isFinite);
                const precipitationChance = Math.max(...hours.map(hour => hour.precipitationChance).filter(Number.isFinite), 0);
                const daytimeForecast = hours.find(hour => new Date(hour.forecastStart * 1000).getHours() >= 6 && new Date(hour.forecastStart * 1000).getHours() < 18) ?? hours[0];
                const overnightForecast = hours.find(hour => new Date(hour.forecastStart * 1000).getHours() >= 18) ?? hours[hours.length - 1];
                return {
                    forecastStart,
                    forecastEnd: forecastStart + 24 * 3600,
                    conditionCode: daytimeForecast?.conditionCode,
                    precipitationChance,
                    temperatureMax: temperatures.length ? Math.max(...temperatures) : undefined,
                    temperatureMin: temperatures.length ? Math.min(...temperatures) : undefined,
                    daytimeForecast,
                    overnightForecast,
                };
            });
            forecastDaily = {
                metadata: forecastHourly?.metadata,
                days,
            };
        } catch (error) {
            Console.error(`CWA Daily: ${error}`);
        } finally {
            Console.info("✅ CWA Daily");
        }
        return forecastDaily;
    }

    async #FetchDataset(dataset) {
        Console.info("☑️ CWA FetchDataset", `dataset: ${dataset}`);
        if (!this.token) throw Error("Missing CWA Authorization token");
        if (this.#cache[dataset]) return this.#cache[dataset];

        const response = await fetch({
            url: `${this.endpoint}/${dataset}?Authorization=${encodeURIComponent(this.token)}&format=JSON`,
        });
        const body = JSON.parse(response?.body ?? "{}");
        if (body?.success !== "true" && body?.success !== true) throw Error(body?.message || body?.result?.message || "CWA request failed");
        this.#cache[dataset] = body;
        Console.info("✅ CWA FetchDataset");
        return body;
    }

    #GetStations(body) {
        return body?.records?.Station ?? body?.records?.station ?? body?.records?.location ?? body?.records?.Location ?? [];
    }

    #GetForecastLocations(body) {
        const locations = body?.records?.Locations ?? body?.records?.locations;
        if (Array.isArray(locations)) return locations.flatMap(group => group.Location ?? group.location ?? []);
        if (locations) return locations.Location ?? locations.location ?? [];
        return body?.records?.location ?? body?.records?.Location ?? [];
    }

    #ForecastItems(location) {
        const elements = location.WeatherElement ?? location.weatherElement ?? [];
        const elementMap = new Map(elements.map(element => [element.ElementName ?? element.elementName, element.Time ?? element.time ?? []]));
        const baseTimes = [...elementMap.values()].sort((a, b) => b.length - a.length)[0] ?? [];
        return baseTimes
            .map(time => {
                const start = this.#ToTimestamp(time.StartTime ?? time.startTime ?? time.DataTime ?? time.dataTime);
                const end = this.#ToTimestamp(time.EndTime ?? time.endTime) || start + 3600;
                return {
                    start,
                    end,
                    wx: this.#ElementAt(elementMap, ["天氣現象", "Wx", "WeatherDescription"], start, end, ["Weather", "WeatherDescription"]),
                    t: this.#Number(this.#ElementAt(elementMap, ["溫度", "T", "Temperature"], start, end, ["Temperature"])),
                    at: this.#Number(this.#ElementAt(elementMap, ["體感溫度", "AT", "ApparentTemperature"], start, end, ["ApparentTemperature"])),
                    rh: this.#Number(this.#ElementAt(elementMap, ["相對濕度", "RH", "RelativeHumidity"], start, end, ["RelativeHumidity"])),
                    pop: this.#Number(this.#ElementAt(elementMap, ["3小時降雨機率", "6小時降雨機率", "12小時降雨機率", "PoP3h", "PoP6h", "PoP12h", "PoP"], start, end, ["ProbabilityOfPrecipitation"])),
                    wd: this.#ElementAt(elementMap, ["風向", "WD", "WindDirection"], start, end, ["WindDirection"]),
                    ws: this.#Number(this.#ElementAt(elementMap, ["風速", "WS", "WindSpeed"], start, end, ["WindSpeed"])),
                };
            })
            .filter(item => item.start);
    }

    #ElementAt(elementMap, names, start, end, valueNames = []) {
        for (const name of names) {
            const times = elementMap.get(name);
            const time = times?.find(time => {
                const itemStart = this.#ToTimestamp(time.StartTime ?? time.startTime ?? time.DataTime ?? time.dataTime);
                const itemEnd = this.#ToTimestamp(time.EndTime ?? time.endTime) || itemStart + 3600;
                return itemStart <= start && itemEnd >= end;
            });
            const value = this.#Value(time?.ElementValue ?? time?.elementValue);
            if (value !== undefined) return value;
        }
        for (const times of elementMap.values()) {
            const time = times?.find(time => {
                const itemStart = this.#ToTimestamp(time.StartTime ?? time.startTime ?? time.DataTime ?? time.dataTime);
                const itemEnd = this.#ToTimestamp(time.EndTime ?? time.endTime) || itemStart + 3600;
                return itemStart <= start && itemEnd >= end;
            });
            const rawValue = Array.isArray(time?.ElementValue ?? time?.elementValue) ? (time?.ElementValue ?? time?.elementValue)?.[0] : (time?.ElementValue ?? time?.elementValue);
            const value = valueNames.map(name => rawValue?.[name]).find(item => item !== undefined && item !== null);
            if (value !== undefined) return value;
        }
    }

    #Nearest(items) {
        const latitude = this.#Number(this.latitude);
        const longitude = this.#Number(this.longitude);
        return items
            .map(item => ({ item, distance: this.#Distance(latitude, longitude, this.#Latitude(item), this.#Longitude(item)) }))
            .filter(({ distance }) => Number.isFinite(distance))
            .sort((a, b) => a.distance - b.distance)?.[0]?.item;
    }

    #Latitude(item) {
        return this.#Number(item.GeoInfo?.Coordinates?.find(coordinate => coordinate.CoordinateName === "WGS84")?.StationLatitude ?? item.GeoInfo?.Coordinates?.[0]?.StationLatitude ?? item.Latitude ?? item.latitude ?? item.lat);
    }

    #Longitude(item) {
        return this.#Number(item.GeoInfo?.Coordinates?.find(coordinate => coordinate.CoordinateName === "WGS84")?.StationLongitude ?? item.GeoInfo?.Coordinates?.[0]?.StationLongitude ?? item.Longitude ?? item.longitude ?? item.lon);
    }

    #Metadata(timeStamp, reportedTime = timeStamp, sourceType = "MODELED") {
        return {
            attributionUrl: "https://opendata.cwa.gov.tw/",
            expireTime: timeStamp + 60 * 60,
            language: "zh-TW",
            latitude: this.latitude,
            longitude: this.longitude,
            providerLogo: providerNameToLogo("中央氣象署", this.version),
            providerName: "中央氣象署",
            readTime: timeStamp,
            reportedTime,
            temporarilyUnavailable: false,
            sourceType,
        };
    }

    #Value(value) {
        if (Array.isArray(value)) return this.#Value(value[0]);
        if (value && typeof value === "object") {
            const knownValue = value.WeatherElement ?? value.Weather ?? value.Temperature ?? value.RelativeHumidity ?? value.ProbabilityOfPrecipitation ?? value.WindDirection ?? value.WindSpeed ?? value.Value ?? value.value ?? value.ElementValue ?? value.elementValue;
            return knownValue ?? Object.values(value).find(item => item !== undefined && item !== null);
        }
        return value;
    }

    #Number(value) {
        const number = Number.parseFloat(this.#Value(value));
        return Number.isFinite(number) && number > -99 ? number : undefined;
    }

    #WindDirection(value) {
        const direction = this.#Value(value);
        const number = Number.parseInt(direction, 10);
        // CWA 用 "-99" 表示缺測;Number.parseInt("-99") = -99 是 finite 數字,會誤判為「北風」
        if (Number.isFinite(number) && number > -99) return number;
        const map = { 北: 0, 東北: 45, 東: 90, 東南: 135, 南: 180, 西南: 225, 西: 270, 西北: 315 };
        return map[direction];
    }

    #Visibility(value) {
        // CWA VisibilityDescription 為帶前綴或範圍字串(例:"21-30"、">30"、"<1"),
        // Number.parseFloat 對後兩者會回傳 NaN 造成資料丟失;改為手動解析並取上限(保守值)
        const raw = this.#Value(value);
        if (typeof raw !== "string") return undefined;
        const trimmed = raw.trim();
        if (!trimmed || trimmed === "-99") return undefined;
        if (trimmed.startsWith(">")) {
            const n = Number.parseFloat(trimmed.slice(1));
            return Number.isFinite(n) ? n * 1000 : undefined;
        }
        if (trimmed.startsWith("<")) {
            const n = Number.parseFloat(trimmed.slice(1));
            return Number.isFinite(n) ? n * 1000 : undefined;
        }
        const range = trimmed.split("-").map(Number.parseFloat);
        if (range.length === 2 && range.every(Number.isFinite)) return Math.max(...range) * 1000;
        const single = Number.parseFloat(trimmed);
        return Number.isFinite(single) && single > -99 ? single * 1000 : undefined;
    }

    #ToTimestamp(value) {
        if (typeof value !== "string") return undefined;
        const timestamp = Date.parse(value);
        // V8 對非日期字串(如 CWA 缺測 sentinel "-99")會 fallback 到 1998-12-31,
        // 透過下限 946684800000 (2000-01-01) 排除;CWA OpenData 自 2020 後才上線,合理
        return Number.isFinite(timestamp) && timestamp >= 946684800000 ? (timestamp / 1000) | 0 : undefined;
    }

    #TaipeiDateKey(timestamp) {
        return new Date(timestamp * 1000 + 8 * 3600 * 1000).toISOString().slice(0, 10);
    }

    #StartOfTaipeiDay(timestamp) {
        return (Date.parse(`${this.#TaipeiDateKey(timestamp)}T00:00:00+08:00`) / 1000) | 0;
    }

    #Distance(lat1, lng1, lat2, lng2) {
        if (![lat1, lng1, lat2, lng2].every(Number.isFinite)) return Number.POSITIVE_INFINITY;
        const rad = Math.PI / 180;
        const dLat = (lat2 - lat1) * rad;
        const dLng = (lng2 - lng1) * rad;
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
        return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }
}
