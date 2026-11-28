#pragma once
#include <Arduino.h>

void startSensorIdentity();
const String& hardwareId();
const String& publicFingerprint();
void startCloudReporter();
void updateClimate(float temperature, float humidity);
