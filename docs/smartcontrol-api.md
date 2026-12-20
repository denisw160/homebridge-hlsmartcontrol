# HTTP interface of the SmartControl

There is no official documentation of this interface. This description was derived from the web page of the SmartControl
and checked with a real device with four channels in December 2026. Other devices or firmware versions may differ.

Statements marked with **(source)** were only read in the scripts of the web page and not tried out.

## Basics

- HTTP on port 80. The tested device does not require a login, but the web page has a setting for it.
- Requests are sent as `application/x-www-form-urlencoded`, responses are JSON or JavaScript.
- The device usually answers within 100 ms and closes the connection after every response.
- An ignored change is also answered with `200 OK`. Query the state to check a change.

### Channels

The values are in percent from 0 to 100, always in this order:

| Position | Parameter | LED   |
|----------|-----------|-------|
| 1        | `ch1`     | White |
| 2        | `ch2`     | Blue  |
| 3        | `ch3`     | Green |
| 4        | `ch4`     | Red   |

Lamps of the type `2Ch` only have the first two channels **(source)**.

### Operating modes

| Mode                    | Switch | Duration | Description                                                 |
|-------------------------|--------|----------|-------------------------------------------------------------|
| Schedule                |        |          | Default, the lamp follows the profile of the current day    |
| Manual color simulation | `cswi` | `ctime`  | The channels are set manually, used by this plugin          |
| Manual time simulation  | `tswi` | `ttime`  | The lamp shows the profile at another time **(source)**     |

After the duration has expired, the lamp returns to the schedule. The modes do not change the stored profiles.

## Overview

| Request              | `action` | Description                                              | Used by the plugin |
|----------------------|----------|----------------------------------------------------------|--------------------|
| `GET /statusvars.js` |          | Current state and profile of the day                     | yes                |
| `POST /stat`         | `10`     | Query the state, **changes the light in manual mode**    | no                 |
| `POST /stat`         | `11`     | Set the simulated time `ch5` **(source)**                | no                 |
| `POST /stat`         | `12`     | Turn the time simulation on or off **(source)**          | no                 |
| `POST /stat`         | `13`     | Set the duration of the time simulation **(source)**     | no                 |
| `POST /stat`         | `14`     | Turn the manual color simulation on or off               | yes                |
| `POST /stat`         | `15`     | Set the duration of the color simulation **(source)**    | no                 |
| `POST /stat`         | `16`     | Turn off the password warning of the web page **(source)** | no               |
| `POST /color`        | `1`      | Set the channels in manual mode                          | yes                |
| `POST /color`        | `10`     | Query the channels                                       | no                 |
| `GET /wpvars.js`     |          | Names of the profiles and weekly schedule                | no                 |

## Query the state

### GET /statusvars.js

This is the recommended query, because it never changes the light. The response is JavaScript in a single line (wrapped
here):

    lang=0;debugMode=0;pwdWarn=0;lamp='4Ch';profNum=3;profile='Example';tsimtime=1220;tsimact=0;csimact=0;
    brightness=[24,16,39,63];times=[0,420,480,1200,1290,1439];CH1=[0,0,30,30,0,0];
    CH2=[0,0,15,20,0,0];CH3=[0,0,60,50,0,0];CH4=[0,0,80,80,0,0];

| Variable       | Description                                                                       |
|----------------|-----------------------------------------------------------------------------------|
| `lang`         | Language of the web page: 0 German, 1 English, 2 French                           |
| `lamp`         | Type of the lamp, `4Ch` or `2Ch`                                                  |
| `profNum`      | Index of the active profile, starts with 0 (the web page shows `P4` for 3)        |
| `profile`      | Name of the active profile                                                        |
| `tsimtime`     | Current or simulated time in minutes since midnight                               |
| `tsimact`      | 1 if the time simulation is active                                                |
| `csimact`      | 1 if the manual color simulation is active                                        |
| `brightness`   | Current values of the channels                                                    |
| `times`        | Points of the active profile in minutes since midnight                            |
| `CH1` to `CH4` | Values of the channels at these points                                            |

### POST /color with action=10

Returns only the channels and does not change the light either:

```json
{ "A": { "action": "10" }, "C": { "no": 4, "ch": [24, 16, 39, 62] } }
```

### POST /stat with action=10

```json
{
  "A": { "action": "10" },
  "S": {
    "dtime": "1220", "stime": 1220, "cINT": 0, "cMOT": 0,
    "tswi": "", "cswi": "true", "ttime": "01:00", "ctime": "01:00"
  },
  "C": { "no": 4, "ch": [0, 0, 0, 50] }
}
```

| Field            | Description                                                        |
|------------------|--------------------------------------------------------------------|
| `A.action`       | The action of the request                                          |
| `S.dtime`        | Time of the device in minutes since midnight                       |
| `S.stime`        | Shown time, differs during the time simulation                     |
| `S.cINT`, `cMOT` | Intensity and movement of the cloud effect **(source)**            |
| `S.tswi`, `cswi` | State of the modes: `"true"` or an empty string                    |
| `S.ttime`, `ctime` | Duration of the modes as `hh:mm`                                 |
| `C.no`, `C.ch`   | Number and values of the channels **before** the request           |

> **Warning:** In manual mode this request also sets the channels. Without `ch1` to `ch4` all channels are set to **0** and
> the light turns off. Use `GET /statusvars.js` to query the state.

## Change the light

First turn on the manual mode:

    POST /stat
    action=14&cswi=true&ctime=01:00

Then set the channels:

    POST /color
    action=1&ch1=0&ch2=0&ch3=0&ch4=50

- `POST /color` is ignored if the manual mode is off. The response is still `200 OK`.
- Channels sent together with `action=14` were ignored in the test, so both requests are necessary.
- The response contains the values from before the change. The new values are visible in `statusvars.js` right after it.
- `ctime` accepts durations from `00:01` to `23:59`. The device counts whole minutes of its clock, so the mode can end up to
  one minute early.

### Return to the schedule

    POST /stat
    action=14&cswi=false&ctime=01:00

The lamp immediately shows the values of the schedule again.

## Conflicts with the web page

While the status page is open and has the focus, it sends `POST /stat` with `action=10` every second. If another client
like this plugin turns on the manual mode, this happens:

1. The page does not know about the manual mode yet and sends no channels. The light turns off.
2. The page notices the manual mode and from now on sends the values of its own sliders. They replace the color of the
   other client.

A page in the background does not send anything. Close the status page while the lamp is controlled by HomeKit.

## Profiles and schedule

`GET /wpvars.js` returns the names of the eight profiles and the index of the profile for each of the seven days:

    lang=0;debugMode=0;profnames=["Profile 1","Profile 2", ...];profsel=[3,3,3,3,3,2,3];

The web page changes them with forms. This was not examined, because it would overwrite stored data.
