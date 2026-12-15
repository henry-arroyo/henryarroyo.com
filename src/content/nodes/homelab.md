---
id: homelab
kind: project
title: "Three Nodes at Home"
label: "Three Nodes at Home"
summary: "A small Proxmox cluster, and why three is the interesting number."
domains: [the-lab, technology]
lenses: [explorer, engineer, performer]
status: published
map: { x: 700, y: 640, z: -0.2, side: right }
order: 3
provenance: "Build brief, initial stories and questions, December 2026. Preview copy for Henry's review. Majority-quorum behaviour is general Proxmox VE/Corosync knowledge."
---

I run a three-node Proxmox cluster at home. It exists so that I can try things on machines nobody else depends on.

## Why three

A cluster has to decide who is in charge, and it does that by majority vote. With two machines, losing one leaves a single vote out of two, which is not a majority. With three, you can lose any one and the remaining two still agree.

So the third machine adds some capacity, but its real contribution is a tie-breaking opinion.

## What I test

The useful experiment is the rude one: take a node away and see what the others do about it. The model below follows the same majority rule. It is a diagram, not a view into my network.
