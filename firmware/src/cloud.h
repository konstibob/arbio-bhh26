#pragma once
#include <Arduino.h>

void startSensorIdentity();
const String& hardwareId();
const String& publicFingerprint();
float displayTemperatureOffset();
void startCloudReporter();
void updateClimate(float temperature, float humidity);
