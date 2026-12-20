Pod::Spec.new do |s|
  s.name           = 'BlurrrRenderer'
  s.version        = '0.1.0'
  s.summary        = 'Native media export bridge for BLURRR STUDIO'
  s.description    = 'AVFoundation-backed single-clip MP4 export bridge.'
  s.author         = 'BLURRR STUDIO'
  s.homepage       = 'https://example.invalid/blurrr-renderer'
  s.license        = { :type => 'MIT' }
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { :git => 'https://example.invalid/blurrr-renderer.git', :tag => s.version.to_s }
  s.source_files   = 'ios/**/*.{h,m,mm,swift}'
  s.dependency 'ExpoModulesCore'
end
