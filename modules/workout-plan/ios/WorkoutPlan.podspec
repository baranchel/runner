Pod::Spec.new do |s|
  s.name           = 'WorkoutPlan'
  s.version        = '1.0.0'
  s.summary        = 'RA-40: reads the WorkoutKit plan of a HealthKit workout'
  s.author         = 'Chronodrom'
  s.homepage       = 'https://github.com/baranchel'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'HealthKit'
  s.weak_frameworks = 'WorkoutKit'   # iOS 17+; the code checks #available
  s.swift_version  = '5.9'           # Swift 5 mode: no strict-concurrency errors for [String: Any]
  s.source_files   = '**/*.swift'
end
