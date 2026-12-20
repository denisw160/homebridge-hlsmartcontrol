# HTTP interface of the SmartControl

There is no official documentation of this interface. The description was derived from the web page of the SmartControl
with firmware v2.1.0 and contains only the parts which are relevant for this plugin. Other versions may differ.

The SmartControl answers on port 80 without authentication. Data is sent as `application/x-www-form-urlencoded`.

## Channels

The lamp has four LED channels with values from 0 to 100, always in this order:

| Position | Parameter | LED   |
|----------|-----------|-------|
| 1        | `ch1`     | White |
| 2        | `ch2`     | Blue  |
| 3        | `ch3`     | Green |
| 4        | `ch4`     | Red   |

## Query the state

    GET /statusvars.js

The response is JavaScript in a single line (wrapped here):

    lang=0;lamp='4Ch';profNum=4;profile='Dunkler';tsimtime=817;tsimact=0;csimact=1;
    brightness=[100,100,100,100];times=[0,900,930,1275,1290,1320,1439];CH1=[0,0,100,100,30,0,0];
    CH2=[0,0,90,90,15,0,0];CH3=[0,0,100,100,15,0,0];CH4=[0,0,100,100,40,0,0];

The plugin uses only `brightness`, the current values of the channels.

Alternatively `POST /color` with `action=10` returns the channels as JSON. The plugin does not use this:

```json
{ "A": { "action": "10" }, "C": { "no": 4, "ch": [0, 0, 0, 0] } }
```

## Change the light

Two requests are necessary. First activate the manual mode:

    POST /stat
    action=14&cswi=true&ctime=01:00

| Parameter | Description                                             |
|-----------|---------------------------------------------------------|
| `cswi`    | Turns the manual mode on                                |
| `ctime`   | Duration of the manual mode, the plugin uses one hour   |

Then set the channels:

    POST /color
    action=1&ch1=0&ch2=0&ch3=0&ch4=100
