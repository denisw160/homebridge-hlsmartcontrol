# Security Policy

## Supported versions

Only the latest version of the plugin receives fixes. Please update before you report a problem.

## Reporting a vulnerability

Please do not open a public issue for security problems.
Report them privately with [GitHub's private vulnerability reporting](https://github.com/denisw160/homebridge-hlsmartcontrol/security/advisories/new)
instead.

Please describe the problem, the affected version and, if possible, the steps to reproduce it.
You will get an answer as soon as possible. This is a hobby project, so it may take a few days.

## Scope

The plugin talks to the SmartControl over plain HTTP in the local network, as the lamp offers no HTTPS and no login.
Anybody in this network can control the lamp without the plugin, so this is no vulnerability of the plugin.
