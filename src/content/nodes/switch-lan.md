---
id: switch-lan
kind: project
title: "Getting a Switch to Join the Game"
label: "Switch LAN play"
summary: "A Nintendo Switch kept asking a Minecraft server the same question. It was waiting for a receipt."
domains: [the-lab, technology]
lenses: [explorer, engineer, performer]
status: published
map: { x: 640, y: 690, z: -0.2, side: right }
order: 2
provenance: "Henry's public write-up: CloudburstMC/Network issue 117 and GeyserMC/Geyser issue 6853, December 10-13, 2026. Henry confirmed on December 14, 2026 that it is not merged. Preview copy for Henry's review."
---

Geyser lets people on the Bedrock edition of Minecraft join servers built for the Java edition. On Bedrock 26.70, a Nintendo Switch could see one of those servers on the local network. It couldn’t join.

## The same request, eight times

The Switch was wrapping its request in a kind of packet that Cloudburst Network, the library underneath Geyser, didn’t recognize. I wrote a decoder for the wrapper. The two machines connected, and about three seconds later the Switch hung up.

A packet capture had the clue. The Switch had sent the same 720 bytes eight times. The server was answering the request, but it never said that the request had arrived.

## The receipt

The missing piece was an acknowledgment: 42 bytes that hand the Switch its own session and sequence numbers back. Once the server sent one, the Switch asked once and joined.

I tested it on a physical Switch. It signed in, entered the world, left, came back, and played for more than ten minutes without dropping.

## Where it stands

This is an experimental fix, and it hasn’t been merged. It acknowledges incoming messages, but it doesn’t yet track its own outgoing ones or filter out duplicates, and it needs automated tests. I’ve shared the findings with the maintainers and asked how they’d like to take it forward.

- [The write-up, with packet layouts and captures](https://github.com/CloudburstMC/Network/issues/117)
- [The experimental code](https://github.com/henry-arroyo/Network/tree/switch-bedrock-26.70)
- [The discussion at Geyser](https://github.com/GeyserMC/Geyser/issues/6853)
